<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

function respond(int $status, array $body): void
{
    http_response_code($status);
    $json = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        error_log('Unable to encode JSON response: ' . json_last_error_msg());
        http_response_code(500);
        echo '{"error":"Impossible de préparer la réponse du serveur."}';
        exit;
    }
    echo $json;
    exit;
}

/* La clé API reste uniquement sur le serveur : jamais dans le HTML ni le JavaScript.
   Elle peut être surchargée par la variable d'environnement GEMINI_API_KEY. */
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
        error_log('Unable to read the project .env file.');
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

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    respond(405, ['error' => 'Méthode non autorisée.']);
}

if (!isset($_FILES['photo'])) {
    respond(400, ['error' => 'Aucune image reçue.']);
}

$photo = $_FILES['photo'];
if (!is_array($photo) || !isset($photo['error'], $photo['tmp_name'], $photo['size'])) {
    respond(400, ['error' => 'Fichier envoyé invalide.']);
}

if ($photo['error'] !== UPLOAD_ERR_OK) {
    $message = $photo['error'] === UPLOAD_ERR_NO_FILE
        ? 'Aucune image reçue.'
        : 'Le téléversement de l’image a échoué.';
    respond(400, ['error' => $message]);
}

if (!is_uploaded_file($photo['tmp_name']) || $photo['size'] <= 0 || $photo['size'] > 10 * 1024 * 1024) {
    respond(400, ['error' => 'L’image doit peser moins de 10 Mo.']);
}

$imageInfo = @getimagesize($photo['tmp_name']);
$mimeTypes = [
    IMAGETYPE_JPEG => 'image/jpeg',
    IMAGETYPE_PNG => 'image/png',
    IMAGETYPE_WEBP => 'image/webp',
];
if ($imageInfo === false || !isset($mimeTypes[$imageInfo[2]])) {
    respond(415, ['error' => 'Format d’image non pris en charge. Utilisez JPEG, PNG ou WebP.']);
}

$apiKey = geminiApiKey();
if ($apiKey === null) {
    error_log('GEMINI_API_KEY is not configured.');
    respond(503, ['error' => 'Le service d’analyse n’est pas configuré sur ce serveur.']);
}

if (!function_exists('curl_init')) {
    error_log('PHP cURL extension is not available.');
    respond(500, ['error' => 'Le service d’analyse est indisponible sur ce serveur.']);
}

$imageData = file_get_contents($photo['tmp_name']);
if ($imageData === false) {
    respond(500, ['error' => 'Impossible de lire l’image envoyée.']);
}

$payload = [
    'contents' => [[
        'parts' => [
            [
                'text' => 'Analyse cette photo de réfrigérateur. Identifie uniquement les ingrédients alimentaires comestibles. Réponds uniquement avec un objet JSON valide de la forme {"ingredients":["ingrédient 1","ingrédient 2"]}, avec les noms d’ingrédients courts, sans texte autour ni balises Markdown.',
            ],
            [
                'inline_data' => [
                    'mime_type' => $mimeTypes[$imageInfo[2]],
                    'data' => base64_encode($imageData),
                ],
            ],
        ],
    ]],
    'generationConfig' => [
        'responseMimeType' => 'application/json',
    ],
];
$encodedPayload = json_encode($payload, JSON_UNESCAPED_UNICODE);
if ($encodedPayload === false) {
    error_log('Unable to encode Gemini request: ' . json_last_error_msg());
    respond(500, ['error' => 'Impossible de préparer l’image pour son analyse.']);
}

$model = getenv('GEMINI_MODEL');
$model = ($model !== false && trim($model) !== '') ? trim($model) : 'gemini-3-flash-preview';
$url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent';
$curl = curl_init($url);
curl_setopt_array($curl, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_POST => true,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'X-goog-api-key: ' . trim($apiKey),
    ],
    CURLOPT_POSTFIELDS => $encodedPayload,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT => 60,
]);

$apiResponse = curl_exec($curl);
$curlError = curl_error($curl);
$httpStatus = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
curl_close($curl);

if ($apiResponse === false) {
    error_log('Gemini request failed: ' . $curlError);
    respond(502, ['error' => 'Le service d’analyse est momentanément inaccessible.']);
}

$apiData = json_decode($apiResponse, true);
if ($httpStatus < 200 || $httpStatus >= 300) {
    error_log('Gemini API returned HTTP ' . $httpStatus . ': ' . substr($apiResponse, 0, 500));
    respond(502, ['error' => 'L’analyse de l’image a échoué. Réessayez plus tard.']);
}

$modelText = $apiData['candidates'][0]['content']['parts'][0]['text'] ?? null;
if (!is_string($modelText)) {
    error_log('Gemini response did not contain generated text.');
    respond(502, ['error' => 'La réponse du service d’analyse est invalide.']);
}

$cleanText = trim($modelText);
if (preg_match('/```(?:json)?\s*([\s\S]*?)```/i', $cleanText, $m)) {
    $cleanText = trim($m[1]);
}
$result = json_decode($cleanText, true);
if (!is_array($result) || !isset($result['ingredients']) || !is_array($result['ingredients'])) {
    error_log('Gemini response did not contain a valid ingredients list: ' . substr($cleanText, 0, 500));
    respond(502, ['error' => 'La réponse du service d’analyse est invalide.']);
}

foreach ($result['ingredients'] as $ingredient) {
    if (!is_string($ingredient)) {
        error_log('Gemini response contained a non-string ingredient.');
        respond(502, ['error' => 'La réponse du service d’analyse est invalide.']);
    }
}

$ingredients = array_values(array_filter(
    array_map(function ($v) { return trim((string) $v); }, $result['ingredients']),
    function ($v) { return $v !== ''; }
));

/* Le classement des recettes est effectué côté client à partir de recipes-data.js :
   recherche souple (au moins un ingrédient en commun), badges « Avec / Sans »,
   tri par nombre d'ingrédients manquants croissant. Aucune base MySQL requise. */
respond(200, [
    'ingredients' => $ingredients,
    'recipes' => [],
]);
