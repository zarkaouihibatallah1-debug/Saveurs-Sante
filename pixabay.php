<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function pixabayRespond(int $status, array $body): void
{
    http_response_code($status);
    $json = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        error_log('Pixabay: unable to encode JSON response: ' . json_last_error_msg());
        http_response_code(500);
        echo '{"error":"Impossible de préparer la réponse du serveur."}';
        exit;
    }
    echo $json;
    exit;
}

function pixabayApiKey(): ?string
{
    $apiKey = getenv('PIXABAY_API_KEY');
    if ($apiKey !== false && trim($apiKey) !== '') {
        $apiKey = trim($apiKey);
        if (!in_array(strtolower($apiKey), ['your_key_here', 'remplacer_par_une_cle_regeneree'], true)) {
            return $apiKey;
        }
    }

    $envPath = dirname(__DIR__) . DIRECTORY_SEPARATOR . '.env';
    if (!is_file($envPath)) {
        return null;
    }
    $lines = file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) {
        error_log('Pixabay: unable to read the project .env file.');
        return null;
    }

    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#' || strpos($line, '=') === false) {
            continue;
        }
        [$name, $value] = explode('=', $line, 2);
        if (trim($name) !== 'PIXABAY_API_KEY') {
            continue;
        }

        $value = trim($value);
        if (strlen($value) >= 2 && (($value[0] === '"' && substr($value, -1) === '"')
            || ($value[0] === "'" && substr($value, -1) === "'"))) {
            $value = substr($value, 1, -1);
        }
        if ($value === '' || in_array(strtolower($value), ['your_key_here', 'remplacer_par_une_cle_regeneree'], true)) {
            return null;
        }

        putenv('PIXABAY_API_KEY=' . $value);
        $_ENV['PIXABAY_API_KEY'] = $value;
        return $value;
    }

    return null;
}

function pixabayFallbackUrl(): string
{
    $scriptPath = str_replace('\\', '/', (string) ($_SERVER['SCRIPT_NAME'] ?? '/site/pixabay.php'));
    $sitePath = rtrim(dirname($scriptPath), '/');
    return $sitePath . '/assets/img/default.jpg';
}

function pixabayValidatedImage(int $recipeId): ?array
{
    $path = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'tools'
        . DIRECTORY_SEPARATOR . 'image_validation' . DIRECTORY_SEPARATOR . 'validated_images.json';
    if (!is_file($path)) {
        return null;
    }
    $json = file_get_contents($path);
    if ($json === false) {
        error_log('Pixabay: unable to read validated_images.json.');
        return null;
    }
    $images = json_decode($json, true);
    if (!is_array($images)) {
        error_log('Pixabay: validated_images.json contains invalid JSON.');
        return null;
    }

    $image = $images[(string) $recipeId] ?? null;
    if (!is_array($image)) {
        foreach ($images as $entry) {
            if (is_array($entry) && (int) ($entry['id_recette'] ?? 0) === $recipeId) {
                $image = $entry;
                break;
            }
        }
    }
    if (!is_array($image) || ($image['status'] ?? null) !== 'validée') {
        return null;
    }
    $url = $image['validated_url'] ?? null;
    $isLocalUrl = is_string($url)
        && strpos($url, '..') === false
        && strpos($url, '/') !== false
        && !preg_match('/^[a-z][a-z0-9+.-]*:/i', $url);
    if (!is_string($url) || (strpos($url, 'https://') !== 0 && !$isLocalUrl)) {
        return null;
    }

    return [
        'url' => $url,
        'source' => $image['source'] ?? null,
        'photographer' => $image['photographer'] ?? null,
        'page_url' => $image['page_url'] ?? null,
        'license' => $image['license'] ?? null,
        'license_url' => $image['license_url'] ?? null,
        'status' => 'validée',
    ];
}

function pixabayCacheFile(int $recipeId): string
{
    return sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'saveurs-sante-pixabay'
        . DIRECTORY_SEPARATOR . 'recipe-' . $recipeId . '.json';
}

function pixabayCachedHits(int $recipeId): ?array
{
    $path = pixabayCacheFile($recipeId);
    if (!is_file($path) || time() - (int) filemtime($path) > 86400) {
        return null;
    }
    $json = file_get_contents($path);
    $cache = $json === false ? null : json_decode($json, true);
    if (!is_array($cache) || !isset($cache['hits']) || !is_array($cache['hits'])) {
        error_log('Pixabay: ignoring invalid cached recipe images for recipe ' . $recipeId . '.');
        return null;
    }
    return $cache['hits'];
}

function pixabayStoreHits(int $recipeId, array $hits): void
{
    $directory = dirname(pixabayCacheFile($recipeId));
    if (!is_dir($directory) && !mkdir($directory, 0700, true) && !is_dir($directory)) {
        error_log('Pixabay: unable to create the image cache directory.');
        return;
    }
    $json = json_encode(['hits' => $hits], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false || file_put_contents(pixabayCacheFile($recipeId), $json, LOCK_EX) === false) {
        error_log('Pixabay: unable to cache search results for recipe ' . $recipeId . '.');
    }
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    pixabayRespond(405, ['error' => 'Méthode non autorisée.']);
}

$recipeId = filter_var(
    $_GET['id'] ?? null,
    FILTER_VALIDATE_INT,
    ['options' => ['min_range' => 1]]
);
if ($recipeId === false) {
    pixabayRespond(400, ['error' => 'Un identifiant de recette valide est requis.']);
}
$mode = (string) ($_GET['mode'] ?? 'candidates');
if (!in_array($mode, ['candidates', 'image'], true)) {
    pixabayRespond(400, ['error' => 'Mode de recherche invalide.']);
}

$source = file_get_contents(__DIR__ . '/assets/data/recipes-data.js');
if ($source === false) {
    error_log('Pixabay: unable to read recipes-data.js.');
    pixabayRespond(500, ['error' => 'Impossible de charger les recettes.']);
}
$json = preg_replace('/^\s*window\.SS_DATA\s*=\s*/', '', $source);
if ($json === null) {
    error_log('Pixabay: unable to parse the recipes data prefix.');
    pixabayRespond(500, ['error' => 'Les données des recettes sont invalides.']);
}
$json = rtrim(trim($json), "; \t\n\r\0\x0B");
$recipeData = json_decode($json, true);
if (!is_array($recipeData) || !isset($recipeData['recettes']) || !is_array($recipeData['recettes'])) {
    error_log('Pixabay: recipes-data.js does not contain valid recipe JSON.');
    pixabayRespond(500, ['error' => 'Les données des recettes sont invalides.']);
}

$recipe = null;
foreach ($recipeData['recettes'] as $candidate) {
    if ((int) ($candidate['id_recette'] ?? 0) === $recipeId) {
        $recipe = $candidate;
        break;
    }
}
if ($recipe === null) {
    pixabayRespond(404, ['error' => 'Recette introuvable.']);
}

if ($mode === 'image') {
    $validatedImage = pixabayValidatedImage($recipeId);
    if ($validatedImage !== null) {
        pixabayRespond(200, [
            'id_recette' => $recipeId,
            'image_url' => $validatedImage['url'],
            'status' => 'validée',
            'source' => $validatedImage,
        ]);
    }
}

$apiKey = pixabayApiKey();
if ($apiKey === null) {
    pixabayRespond(503, ['error' => 'PIXABAY_API_KEY est absente ou non configurée sur le serveur.']);
}
if (!function_exists('curl_init')) {
    error_log('Pixabay: PHP cURL extension is not available.');
    pixabayRespond(500, ['error' => 'Le service d’images est indisponible sur ce serveur.']);
}

$terms = array_filter([
    trim((string) ($recipe['titre'] ?? '')),
    trim((string) ($recipe['nom_original'] ?? '')),
    trim((string) ($recipe['pays'] ?? '')),
]);
$query = implode(' ', array_unique($terms));
$requestUrl = 'https://pixabay.com/api/?' . http_build_query([
    'key' => $apiKey,
    'q' => $query,
    'category' => 'food',
    'image_type' => 'photo',
    'orientation' => 'horizontal',
    'per_page' => 3,
    'safesearch' => 'true',
    'lang' => 'fr',
], '', '&', PHP_QUERY_RFC3986);

$hits = pixabayCachedHits($recipeId);
if ($hits === null) {
    $curl = curl_init($requestUrl);
    if ($curl === false) {
        error_log('Pixabay: unable to initialize cURL.');
        pixabayRespond(500, ['error' => 'Impossible de préparer la recherche d’images.']);
    }
    curl_setopt_array($curl, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => ['Accept: application/json'],
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 25,
    ]);
    $response = curl_exec($curl);
    $curlError = curl_error($curl);
    $httpStatus = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
    curl_close($curl);

    if ($response === false) {
        error_log('Pixabay request failed: ' . $curlError);
        pixabayRespond(502, ['error' => 'Pixabay est momentanément inaccessible.']);
    }
    if ($httpStatus < 200 || $httpStatus >= 300) {
        error_log('Pixabay returned HTTP ' . $httpStatus . '.');
        pixabayRespond(502, ['error' => 'La recherche Pixabay a échoué. Vérifiez la clé API et réessayez.']);
    }

    $apiData = json_decode($response, true);
    if (!is_array($apiData) || !isset($apiData['hits']) || !is_array($apiData['hits'])) {
        error_log('Pixabay returned an invalid search response.');
        pixabayRespond(502, ['error' => 'La réponse de Pixabay est invalide.']);
    }
    $hits = $apiData['hits'];
    pixabayStoreHits($recipeId, $hits);
}

$candidates = [];
foreach (array_slice($hits, 0, 3) as $hit) {
    $imageUrl = $hit['webformatURL'] ?? null;
    $pageUrl = $hit['pageURL'] ?? null;
    if (!is_string($imageUrl) || !is_string($pageUrl)
        || strpos($imageUrl, 'https://') !== 0 || strpos($pageUrl, 'https://pixabay.com/') !== 0) {
        continue;
    }
    $candidates[] = [
        'url' => $imageUrl,
        'preview_url' => is_string($hit['previewURL'] ?? null) ? $hit['previewURL'] : $imageUrl,
        'source' => 'Pixabay',
        'photographer' => is_string($hit['user'] ?? null) ? $hit['user'] : null,
        'page_url' => $pageUrl,
        'license' => 'Pixabay Content License',
        'license_url' => 'https://pixabay.com/service/license-summary/',
        'tags' => is_string($hit['tags'] ?? null) ? $hit['tags'] : null,
        'status' => 'à vérifier',
    ];
}

if ($candidates === []) {
    $fallbackImage = pixabayFallbackUrl();
    if ($mode === 'image') {
        pixabayRespond(200, [
            'id_recette' => $recipeId,
            'image_url' => $fallbackImage,
            'status' => 'introuvable',
            'source' => null,
        ]);
    }
    pixabayRespond(200, [
        'id_recette' => $recipeId,
        'titre' => (string) ($recipe['titre'] ?? ''),
        'pays' => (string) ($recipe['pays'] ?? ''),
        'status' => 'introuvable',
        'candidates' => [],
        'fallback_image' => $fallbackImage,
    ]);
}

if ($mode === 'image') {
    pixabayRespond(200, [
        'id_recette' => $recipeId,
        'image_url' => $candidates[0]['url'],
        'status' => 'à vérifier',
        'source' => $candidates[0],
    ]);
}

pixabayRespond(200, [
    'id_recette' => $recipeId,
    'titre' => (string) ($recipe['titre'] ?? ''),
    'pays' => (string) ($recipe['pays'] ?? ''),
    'status' => 'à vérifier',
    'candidates' => $candidates,
]);
