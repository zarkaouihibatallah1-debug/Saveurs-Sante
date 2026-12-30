<?php
declare(strict_types=1);

/* Coach culinaire intelligent — V1
   Clé API exclusivement côté serveur (jamais dans le HTML/JS).
   La recette et ses étapes sont relues depuis assets/data/recipes-data.js :
   le contexte envoyé au modèle ne dépend pas de données modifiables côté client. */

header('Content-Type: application/json; charset=utf-8');

function respond(int $status, array $body): void
{
    http_response_code($status);
    $json = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        error_log('Coach: unable to encode JSON response: ' . json_last_error_msg());
        http_response_code(500);
        echo '{"error":"Impossible de préparer la réponse du serveur."}';
        exit;
    }
    echo $json;
    exit;
}

function geminiApiKey(): ?string
{
    $env = getenv('GEMINI_API_KEY');
    if ($env !== false && trim($env) !== '') {
        return trim($env);
    }

    $envPath = dirname(__DIR__) . DIRECTORY_SEPARATOR . '.env';
    if (!is_file($envPath)) {
        return null;
    }
    $lines = file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) {
        error_log('Coach: unable to read the project .env file.');
        return null;
    }

    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#' || strpos($line, '=') === false) {
            continue;
        }
        [$name, $value] = explode('=', $line, 2);
        if (trim($name) !== 'GEMINI_API_KEY') {
            continue;
        }

        $value = trim($value);
        if (strlen($value) >= 2 && (($value[0] === '"' && substr($value, -1) === '"')
            || ($value[0] === "'" && substr($value, -1) === "'"))) {
            $value = substr($value, 1, -1);
        }
        return $value !== '' ? $value : null;
    }

    return null;
}

function geminiModel(): string
{
    $env = getenv('GEMINI_MODEL');
    return ($env !== false && trim($env) !== '') ? trim($env) : 'gemini-3-flash-preview';
}

/** Appel Gemini (texte seul ou texte + image) ; renvoie le texte généré ou null. */
function callGemini(array $parts, string $apiKey): ?string
{
    $payload = [
        'contents' => [['parts' => $parts]],
        'generationConfig' => ['responseMimeType' => 'application/json'],
    ];
    $encoded = json_encode($payload, JSON_UNESCAPED_UNICODE);
    if ($encoded === false) {
        error_log('Coach: unable to encode Gemini request: ' . json_last_error_msg());
        return null;
    }

    $url = 'https://generativelanguage.googleapis.com/v1beta/models/'
        . rawurlencode(geminiModel()) . ':generateContent';
    $curl = curl_init($url);
    curl_setopt_array($curl, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'X-goog-api-key: ' . trim($apiKey),
        ],
        CURLOPT_POSTFIELDS => $encoded,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 60,
    ]);
    $response = curl_exec($curl);
    $curlError = curl_error($curl);
    $status = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
    curl_close($curl);

    if ($response === false) {
        error_log('Coach: Gemini request failed: ' . $curlError);
        return null;
    }
    if ($status < 200 || $status >= 300) {
        error_log('Coach: Gemini HTTP ' . $status . ': ' . substr($response, 0, 500));
        return null;
    }
    $data = json_decode($response, true);
    $text = $data['candidates'][0]['content']['parts'][0]['text'] ?? null;
    if (!is_string($text)) {
        error_log('Coach: Gemini response contained no text.');
        return null;
    }
    $text = trim($text);
    if (preg_match('/```(?:json)?\s*([\s\S]*?)```/i', $text, $m)) {
        $text = trim($m[1]);
    }
    return $text;
}

function parseModelJson(?string $text): ?array
{
    if ($text === null || $text === '') {
        return null;
    }
    $data = json_decode($text, true);
    return is_array($data) ? $data : null;
}

function loadRecipes(): array
{
    $raw = @file_get_contents(__DIR__ . '/assets/data/recipes-data.js');
    if ($raw === false) {
        return [];
    }
    $json = preg_replace('/^\s*window\.SS_DATA\s*=\s*/', '', $raw);
    $json = rtrim(trim((string) $json), "; \t\n\r\0\x0B");
    $data = json_decode((string) $json, true);
    return is_array($data) ? $data : [];
}

function shortText(string $s, int $limit = 220): string
{
    $s = trim(preg_replace('/\s+/u', ' ', $s) ?? '');
    if (mb_strlen($s, 'UTF-8') <= $limit) {
        return $s;
    }
    return mb_substr($s, 0, $limit - 1, 'UTF-8') . '…';
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    respond(405, ['error' => 'Méthode non autorisée.']);
}

$apiKey = geminiApiKey();
if ($apiKey === null) {
    error_log('Coach: GEMINI_API_KEY is not configured.');
    respond(503, ['error' => 'Le service du coach n’est pas configuré sur ce serveur.']);
}

$data = loadRecipes();
$recettes = $data['recettes'] ?? [];
$idRecette = (int) ($_POST['id_recette'] ?? 0);
$etapeIdx = (int) ($_POST['etape'] ?? 0);
$action = (string) ($_POST['action'] ?? 'analyse');

$recipe = null;
foreach ($recettes as $candidate) {
    if ((int) ($candidate['id_recette'] ?? 0) === $idRecette) {
        $recipe = $candidate;
        break;
    }
}
if ($recipe === null) {
    respond(404, ['error' => 'Recette introuvable.']);
}
$steps = $recipe['etapes'] ?? [];
if ($etapeIdx < 0 || $etapeIdx >= count($steps)) {
    respond(400, ['error' => 'Étape invalide.']);
}
$currentStep = shortText((string) ($steps[$etapeIdx]['t'] ?? ''), 600);
$ingredients = $recipe['ingredients'] ?? [];
$ingredientNames = array_values(array_map(
    static fn ($ing): string => (string) ($ing['nom'] ?? ''),
    $ingredients
));

/* Ingrédients de la recette mentionnés dans l'étape actuelle */
$expected = [];
foreach ($ingredientNames as $name) {
    if ($name !== '' && mb_stripos($currentStep, $name, 0, 'UTF-8') !== false) {
        $expected[] = $name;
    }
}
if (!$expected) {
    $expected = array_slice($ingredientNames, 0, 4);
}
$context = [
    'titre' => (string) ($recipe['titre'] ?? ''),
    'etape_numero' => $etapeIdx + 1,
    'etape_total' => count($steps),
    'instruction' => $currentStep,
    'ingredients_attendus' => $expected,
];

/* ---------- Mode question / substitution ---------- */
if ($action === 'question') {
    $question = shortText((string) ($_POST['question'] ?? ''), 400);
    if ($question === '') {
        respond(400, ['error' => 'Votre question est vide.']);
    }

    /* Alternatives possibles dans la même catégorie que l'ingrédient demandé */
    $alternatives = [];
    $cats = [];
    foreach (($data['categorie_ingredient'] ?? []) as $cat) {
        $cats[(int) $cat['id_categorie']] = (string) $cat['nom'];
    }
    $catOf = [];
    foreach (($data['ingredient'] ?? []) as $ing) {
        $catOf[mb_strtolower((string) $ing['nom'], 'UTF-8')] = (int) ($ing['id_categorie'] ?? 0);
    }
    foreach ($ingredientNames as $name) {
        $low = mb_strtolower($name, 'UTF-8');
        if (mb_stripos($question, $name, 0, 'UTF-8') !== false && isset($catOf[$low])) {
            $cid = $catOf[$low];
            foreach (($data['ingredient'] ?? []) as $ing) {
                if ((int) ($ing['id_categorie'] ?? 0) === $cid
                    && mb_strtolower((string) $ing['nom'], 'UTF-8') !== $low) {
                    $alternatives[] = (string) $ing['nom'];
                }
            }
            break;
        }
    }
    $alternatives = array_values(array_unique($alternatives));
    if (count($alternatives) > 25) {
        $alternatives = array_slice($alternatives, 0, 25);
    }

    $prompt = "Tu es le coach culinaire de « {$context['titre']} ».\n"
        . "Étape actuelle ({$context['etape_numero']}/{$context['etape_total']}) : {$context['instruction']}\n"
        . "Ingrédients de la recette : " . implode(', ', $ingredientNames) . "\n"
        . ($alternatives ? "Substitutions possibles dans la même catégorie : " . implode(', ', $alternatives) . "\n" : '')
        . "Question de l'utilisateur : « {$question} »\n"
        . "Règles : réponds en français, en 2 phrases maximum, uniquement à partir des informations de cette recette. "
        . "Ne fabrique jamais de température ni de durée absentes de la recette. "
        . "Pour la sécurité alimentaire ou la cuisson d'une viande crue, demande une vérification humaine. "
        . "Si l'information n'est pas dans la recette, dis-le simplement et propose de confirmer manuellement.\n"
        . "Réponds uniquement avec un JSON valide : {\"reponse\":\"...\",\"confiance\":\"elevee|moyenne|faible\",\"avertissement\":false}";

    $model = parseModelJson(callGemini([['text' => $prompt]], $apiKey));
    $reply = is_array($model) && is_string($model['reponse'] ?? null)
        ? shortText($model['reponse'], 260)
        : 'Je n’ai pas compris cette question ou l’information n’est pas indiquée dans la recette. Reformulez-la, ou utilisez le bouton « Étape terminée » pour continuer.';
    $confiance = is_array($model) && in_array($model['confiance'] ?? '', ['elevee', 'moyenne', 'faible'], true)
        ? $model['confiance'] : 'moyenne';
    $warning = is_array($model) && !empty($model['avertissement']);

    respond(200, [
        'reponse' => $reply,
        'confiance' => $confiance,
        'avertissement' => (bool) $warning,
        'securite' => 'Une photo ou un conseil ne remplace pas votre vérification : contrôlez toujours la fraîcheur et la cuisson vous-même.',
    ]);
}

/* ---------- Mode analyse d'image ---------- */
if ($action !== 'analyse') {
    respond(400, ['error' => 'Action inconnue.']);
}
if (!isset($_FILES['photo'])) {
    respond(400, ['error' => 'Aucune image reçue.']);
}
$photo = $_FILES['photo'];
if (!is_array($photo) || !isset($photo['error'], $photo['tmp_name'], $photo['size'])
    || $photo['error'] !== UPLOAD_ERR_OK
    || !is_uploaded_file($photo['tmp_name'])
    || $photo['size'] <= 0 || $photo['size'] > 10 * 1024 * 1024) {
    respond(400, ['error' => 'Image invalide ou trop lourde (10 Mo maximum).']);
}
$info = @getimagesize($photo['tmp_name']);
$mimes = [IMAGETYPE_JPEG => 'image/jpeg', IMAGETYPE_PNG => 'image/png', IMAGETYPE_WEBP => 'image/webp'];
if ($info === false || !isset($mimes[$info[2]])) {
    respond(415, ['error' => 'Format non pris en charge. Utilisez JPEG, PNG ou WebP.']);
}
$bytes = file_get_contents($photo['tmp_name']);
if ($bytes === false) {
    respond(500, ['error' => 'Impossible de lire l’image envoyée.']);
}

$prompt = "Tu es un coach culinaire prudent qui aide à suivre une recette à partir d'une photo du plan de travail.\n"
    . "Recette : « {$context['titre']} » — étape {$context['etape_numero']}/{$context['etape_total']}.\n"
    . "Instruction attendue : « {$context['instruction']} »\n"
    . "Éléments attendus visibles : " . implode(', ', $expected) . "\n"
    . "Règles impératives :\n"
    . "- Le niveau de confiance porte sur la correspondance entre la photo et L'ACTION DE L'ÉTAPE, pas seulement sur la présence d'un ingrédient.\n"
    . "- Image floue, sombre, partiellement masquée ou ambiguë => confiance « moyenne » ou « faible ».\n"
    . "- Ne conclus jamais qu'un aliment est propre à la consommation ; en cas de doute sur la fraîcheur, une odeur, une moisissure ou une cuisson insuffisante, mets securite_alimentaire à true.\n"
    . "- N'invente jamais de température ni de durée qui ne figurent pas dans l'instruction.\n"
    . "- Sois bref : message de 2 phrases maximum, en français, sans texte autour.\n"
    . "Réponds uniquement avec un JSON valide : "
    . "{\"confiance\":\"elevee|moyenne|faible\",\"observation\":\"ce que tu vois, en une phrase\","
    . "\"securite_alimentaire\":false,\"message\":\"instruction courte adaptée à l'étape\"}";

$model = parseModelJson(callGemini([
    ['text' => $prompt],
    ['inline_data' => ['mime_type' => $mimes[$info[2]], 'data' => base64_encode($bytes)]],
], $apiKey));

$confiance = is_array($model) && in_array($model['confiance'] ?? '', ['elevee', 'moyenne', 'faible'], true)
    ? $model['confiance'] : 'faible';
$observation = is_array($model) && is_string($model['observation'] ?? null)
    ? shortText($model['observation'], 180) : '';
$message = is_array($model) && is_string($model['message'] ?? null)
    ? shortText($model['message'], 220) : '';
$safetyFlag = is_array($model) && !empty($model['securite_alimentaire']);
$safetyWords = '/moisi|pourri|p[ée]rim[ée]|mauvaise odeur|cru|insuffisamment cuit|sang|contamin|toxique|pourriture/i';
if (!$safetyFlag && ($observation !== '' || $message !== '')) {
    $safetyFlag = (bool) preg_match($safetyWords, $observation . ' ' . $message);
}

/* Moteur de décision : la confiance, pas la seule détection, commande la suite */
if ($safetyFlag) {
    $result = [
        'confiance' => 'faible',
        'action' => 'securite',
        'etape_validee' => false,
        'observation' => $observation,
        'message' => 'Avertissement sécurité alimentaire : une photo ne garantit pas qu’un aliment est propre à la consommation. Vérifiez vous-même la fraîcheur et la cuisson avant de continuer.',
    ];
} elseif ($confiance === 'elevee') {
    $result = [
        'confiance' => 'elevee',
        'action' => 'valider',
        'etape_validee' => true,
        'observation' => $observation,
        'message' => $message !== '' ? $message : 'Les éléments attendus sont bien visibles. Vous pouvez passer à l’étape suivante.',
    ];
} elseif ($confiance === 'moyenne') {
    $result = [
        'confiance' => 'moyenne',
        'action' => 'confirmer',
        'etape_validee' => false,
        'observation' => $observation,
        'message' => $message !== '' ? $message : 'L’image n’est pas assez nette : est-ce bien l’état attendu pour cette étape ?',
    ];
} else {
    $result = [
        'confiance' => 'faible',
        'action' => 'arreter',
        'etape_validee' => false,
        'observation' => $observation,
        'message' => 'Je ne reconnais pas suffisamment cette préparation. Rapprochez la caméra ou améliorez la lumière, puis réessayez — ou confirmez l’étape manuellement.',
    ];
}

$result['securite'] = 'Une photo ne permet jamais de garantir qu’un aliment est propre à la consommation : vérifiez toujours vous-même.';
respond(200, $result);
