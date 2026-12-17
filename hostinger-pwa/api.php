<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB
const TMP_RETENTION_SECONDS = 7200; // 2 horas
const HTTP_TIMEOUT_SECONDS = 30;

function jsonResponse(int $status, array $payload): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function loadConfig(): array
{
    $candidates = [
        dirname(__DIR__, 1) . '/hopdanca_config.php',
        dirname(__DIR__, 2) . '/hopdanca_config.php',
        __DIR__ . '/config.php',
    ];

    foreach ($candidates as $path) {
        if (is_file($path)) {
            $cfg = require $path;
            if (is_array($cfg)) {
                return $cfg;
            }
        }
    }

    jsonResponse(500, ['error' => 'Arquivo de configuração não encontrado no servidor.']);
    exit;
}

function startSecureSession(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }

    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');

    ini_set('session.use_strict_mode', '1');
    session_name('HOPDANCA_SESS');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'domain' => '',
        'secure' => $isHttps,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    session_start();

    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
}

function requireAuthAndCsrf(): void
{
    if (empty($_SESSION['authenticated'])) {
        jsonResponse(401, ['error' => 'Não autenticado.']);
    }

    $headerToken = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    $sessionToken = $_SESSION['csrf_token'] ?? '';
    if (!is_string($headerToken) || $headerToken === '' || !hash_equals($sessionToken, $headerToken)) {
        jsonResponse(403, ['error' => 'Token CSRF inválido.']);
    }
}

function requireVmToken(array $config): void
{
    $expected = (string) ($config['vm_upload_token'] ?? '');
    $provided = (string) ($_SERVER['HTTP_X_VM_UPLOAD_TOKEN'] ?? '');
    if ($expected === '' || $provided === '' || !hash_equals($expected, $provided)) {
        jsonResponse(401, ['error' => 'Token da VM inválido ou ausente.']);
    }
}

function verifyPassword(string $input, string $configured): bool
{
    if ($configured === '' || str_starts_with($configured, 'TROQUE_POR_')) {
        return false;
    }
    if (str_starts_with($configured, '$2y$') || str_starts_with($configured, '$argon2')) {
        return password_verify($input, $configured);
    }
    return hash_equals($configured, $input);
}

function loadOficinaConfig(): array
{
    $candidates = [
        __DIR__ . '/oficina.json',
        dirname(__DIR__) . '/config/oficina.json',
    ];

    foreach ($candidates as $path) {
        if (is_file($path)) {
            $decoded = json_decode((string) file_get_contents($path), true);
            if (is_array($decoded)) {
                return $decoded;
            }
        }
    }

    jsonResponse(500, ['error' => 'Arquivo oficina.json não encontrado ou inválido.']);
    exit;
}

function formatOficinaContext(array $oficina): string
{
    $lines = [
        'Marca: ' . ($oficina['marca'] ?? '') . (!empty($oficina['parceria']) ? ' (em parceria com ' . $oficina['parceria'] . ')' : '') . '.',
        'Tom de voz: ' . ($oficina['tom_de_voz'] ?? '') . '.',
        !empty($oficina['foco']) ? 'Foco: ' . $oficina['foco'] . '.' : '',
        'Local: ' . ($oficina['endereco'] ?? '') . '.',
        'Grade de aulas:',
    ];

    foreach ($oficina['grade'] ?? [] as $bloco) {
        $horarios = [];
        foreach ($bloco['horarios'] ?? [] as $h) {
            $horarios[] = ($h['hora'] ?? '') . ' (' . ($h['turma'] ?? '') . ')';
        }
        $lines[] = '- ' . ($bloco['dias'] ?? '') . ' (' . ($bloco['professor'] ?? '') . '): '
            . implode(', ', $horarios) . ' — WhatsApp ' . ($bloco['whatsapp'] ?? '') . '.';
    }

    $pacotes = [];
    foreach ($oficina['valores']['pacote_mensal'] ?? [] as $p) {
        $pacotes[] = ($p['frequencia'] ?? '') . ' ' . ($p['valor'] ?? '');
    }
    if ($pacotes) {
        $lines[] = 'Valores vigentes:';
        $lines[] = '- Pacote Mensal: ' . implode(' | ', $pacotes) . '.';
    }
    if (!empty($oficina['valores']['aulas_particulares'])) {
        $lines[] = '- Aulas Particulares: ' . $oficina['valores']['aulas_particulares'] . '.';
    }
    if (!empty($oficina['cta_principal'])) {
        $lines[] = 'Chamada para ação principal: ' . $oficina['cta_principal'] . '.';
    }

    return implode("\n", array_filter($lines));
}

function stripMarkdown(string $text): string
{
    $text = preg_replace('/\*\*(.*?)\*\*/s', '$1', $text) ?? $text;
    $text = preg_replace('/__(.*?)__/s', '$1', $text) ?? $text;
    $text = preg_replace('/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?]|$)/m', '$1$2', $text) ?? $text;
    $text = preg_replace('/`([^`]+)`/', '$1', $text) ?? $text;
    $text = preg_replace('/^\s{0,3}#{1,6}\s+/m', '', $text) ?? $text;
    return trim($text);
}

function httpRequestJson(string $url, string $method = 'GET', ?string $body = null, array $headers = []): array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_TIMEOUT => HTTP_TIMEOUT_SECONDS,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_HTTPHEADER => $headers,
    ]);
    if ($body !== null) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
    }

    $raw = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($raw === false) {
        throw new RuntimeException('Erro de rede HTTP: ' . $curlErr);
    }

    $decoded = json_decode($raw, true);
    return [$status, is_array($decoded) ? $decoded : ['raw' => $raw]];
}

function cleanupOldTempFiles(string $tmpDir): void
{
    if (!is_dir($tmpDir)) {
        return;
    }
    $cutoff = time() - TMP_RETENTION_SECONDS;
    foreach (glob($tmpDir . '/post-*.jpg') ?: [] as $file) {
        if (is_file($file) && filemtime($file) !== false && filemtime($file) < $cutoff) {
            @unlink($file);
        }
    }
}

function saveValidatedJpegUpload(array $file, string $tmpDir): array
{
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        jsonResponse(400, ['error' => 'Falha no upload da imagem.']);
    }
    if (($file['size'] ?? 0) <= 0 || ($file['size'] ?? 0) > MAX_UPLOAD_BYTES) {
        jsonResponse(400, ['error' => 'Imagem deve ter entre 1 byte e 8 MB.']);
    }

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file((string) $file['tmp_name']);
    if ($mime !== 'image/jpeg' || @getimagesize((string) $file['tmp_name']) === false) {
        jsonResponse(400, ['error' => 'Apenas imagens JPEG válidas são permitidas.']);
    }

    if (!is_dir($tmpDir) && !mkdir($tmpDir, 0755, true)) {
        jsonResponse(500, ['error' => 'Não foi possível preparar a pasta temporária.']);
    }

    cleanupOldTempFiles($tmpDir);

    $filename = 'post-' . bin2hex(random_bytes(12)) . '.jpg';
    $destPath = $tmpDir . '/' . $filename;
    if (!move_uploaded_file((string) $file['tmp_name'], $destPath)) {
        jsonResponse(500, ['error' => 'Falha ao salvar imagem temporária.']);
    }
    @chmod($destPath, 0644);

    return [$filename, $destPath];
}

function callGemini(string $apiKey, string $model, string $prompt): array
{
    $normalizedModel = str_starts_with($model, 'models/') ? $model : 'models/' . ltrim($model, '/');
    $url = 'https://generativelanguage.googleapis.com/v1beta/' . $normalizedModel . ':generateContent?key=' . rawurlencode($apiKey);
    $payload = json_encode([
        'contents' => [['parts' => [['text' => $prompt]]]],
    ]);
    return httpRequestJson($url, 'POST', $payload ?: '{}', ['Content-Type: application/json']);
}

function publishToMeta(array $config, string $imageUrl, string $caption, string $mediaType): array
{
    $igUserId = (string) ($config['ig_user_id'] ?? '');
    $accessToken = (string) ($config['ig_access_token'] ?? '');
    $graphVersion = (string) ($config['ig_graph_version'] ?? 'v21.0');

    if ($igUserId === '' || $accessToken === '') {
        throw new RuntimeException('Configuração da Meta Graph API incompleta.');
    }

    $params = [
        'image_url' => $imageUrl,
        'access_token' => $accessToken,
    ];
    if ($mediaType === 'STORIES') {
        $params['media_type'] = 'STORIES';
    } elseif ($caption !== '') {
        $params['caption'] = $caption;
    }

    [$status, $container] = httpRequestJson(
        "https://graph.facebook.com/{$graphVersion}/" . rawurlencode($igUserId) . '/media',
        'POST',
        http_build_query($params),
        ['Content-Type: application/x-www-form-urlencoded']
    );

    if ($status < 200 || $status >= 300 || empty($container['id'])) {
        throw new RuntimeException('Falha ao criar contêiner Meta: ' . json_encode($container));
    }

    $containerId = (string) $container['id'];
    $ready = false;
    for ($i = 0; $i < 15; $i++) {
        [$stCode, $stData] = httpRequestJson(
            "https://graph.facebook.com/{$graphVersion}/" . rawurlencode($containerId) . '?fields=status_code,status',
            'GET',
            null,
            ['Authorization: Bearer ' . $accessToken]
        );
        if ($stCode < 200 || $stCode >= 300) {
            throw new RuntimeException('Falha ao consultar contêiner Meta: ' . json_encode($stData));
        }
        $state = $stData['status_code'] ?? '';
        if ($state === 'FINISHED') {
            $ready = true;
            break;
        }
        if ($state === 'ERROR' || $state === 'EXPIRED') {
            throw new RuntimeException('Erro no processamento do contêiner Meta: ' . json_encode($stData));
        }
        sleep(2);
    }

    if (!$ready) {
        throw new RuntimeException('Tempo limite aguardando processamento do contêiner Meta.');
    }

    [$pubStatus, $pubData] = httpRequestJson(
        "https://graph.facebook.com/{$graphVersion}/" . rawurlencode($igUserId) . '/media_publish',
        'POST',
        http_build_query([
            'creation_id' => $containerId,
            'access_token' => $accessToken,
        ]),
        ['Content-Type: application/x-www-form-urlencoded']
    );

    if ($pubStatus < 200 || $pubStatus >= 300 || empty($pubData['id'])) {
        throw new RuntimeException('Falha ao publicar mídia na Meta: ' . json_encode($pubData));
    }

    return [
        'container_id' => $containerId,
        'media_id' => (string) $pubData['id'],
    ];
}

$config = loadConfig();
$action = (string) ($_GET['action'] ?? '');
$method = (string) ($_SERVER['REQUEST_METHOD'] ?? 'GET');
$tmpDir = __DIR__ . '/tmp';

if ($action === 'vm-upload' && $method === 'POST') {
    requireVmToken($config);
    $baseUrl = rtrim((string) ($config['public_base_url'] ?? ''), '/');
    if (!str_starts_with($baseUrl, 'https://')) {
        jsonResponse(500, ['error' => 'public_base_url inválida: deve iniciar com https://.']);
    }
    if (empty($_FILES['image'])) {
        jsonResponse(400, ['error' => 'Campo "image" obrigatório.']);
    }
    [$filename] = saveValidatedJpegUpload($_FILES['image'], $tmpDir);
    jsonResponse(200, [
        'ok' => true,
        'filename' => $filename,
        'url' => $baseUrl . '/tmp/' . $filename,
    ]);
}

if ($action === 'vm-delete' && $method === 'POST') {
    requireVmToken($config);
    $body = json_decode((string) file_get_contents('php://input'), true);
    $filename = (string) ($body['filename'] ?? '');
    if (!preg_match('/^post-[a-f0-9]+\.jpg$/', $filename)) {
        jsonResponse(400, ['error' => 'Nome de arquivo inválido.']);
    }
    $target = $tmpDir . '/' . $filename;
    if (is_file($target)) {
        @unlink($target);
    }
    jsonResponse(200, ['ok' => true]);
}

startSecureSession();

if ($action === 'session' && $method === 'GET') {
    jsonResponse(200, [
        'authenticated' => !empty($_SESSION['authenticated']),
        'csrf_token' => $_SESSION['csrf_token'],
    ]);
}

if ($action === 'login' && $method === 'POST') {
    $body = json_decode((string) file_get_contents('php://input'), true);
    $password = (string) ($body['password'] ?? '');
    if (!verifyPassword($password, (string) ($config['app_password'] ?? ''))) {
        sleep(1);
        jsonResponse(401, ['error' => 'Senha incorreta ou configuração padrão não alterada.']);
    }
    session_regenerate_id(true);
    $_SESSION['authenticated'] = true;
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    jsonResponse(200, [
        'ok' => true,
        'csrf_token' => $_SESSION['csrf_token'],
    ]);
}

if ($action === 'logout' && $method === 'POST') {
    requireAuthAndCsrf();
    $_SESSION = [];
    session_destroy();
    jsonResponse(200, ['ok' => true]);
}

if ($action === 'caption' && $method === 'POST') {
    requireAuthAndCsrf();
    $body = json_decode((string) file_get_contents('php://input'), true);
    $tema = trim((string) ($body['tema'] ?? ''));
    if ($tema === '') {
        jsonResponse(400, ['error' => 'Informe o tema do post.']);
    }

    $oficina = loadOficinaConfig();
    $contexto = formatOficinaContext($oficina);
    $prompt = implode("\n", [
        'Escreve uma legenda pronta para o Instagram em português (com emojis moderados e hashtags relevantes).',
        'Usa estritamente as informações abaixo, sem inventar preços ou horários diferentes.',
        'Não uses formatação Markdown (sem asteriscos como **negrito** ou *itálico*), porque o Instagram exibe esses símbolos literalmente.',
        'Revisa a ortografia das hashtags (ex.: #TerceiraIdade, não #TerçaIdade).',
        'Mantém o texto envolvente, claro e direto, terminando com o CTA oficial.',
        '',
        $contexto,
        '',
        'Tema do post: ' . $tema,
    ]);

    $model = (string) ($config['gemini_model'] ?? 'models/gemini-3.5-flash-lite');
    $primaryKey = (string) ($config['gemini_api_key'] ?? '');
    $backupKey = (string) ($config['gemini_api_key_backup'] ?? '');

    if ($primaryKey === '') {
        jsonResponse(500, ['error' => 'GEMINI_API_KEY não configurada.']);
    }

    try {
        [$status, $data] = callGemini($primaryKey, $model, $prompt);
        $shouldFallback = ($status === 402 || $status === 429 || ($status >= 500 && $status <= 599));
        if (($status < 200 || $status >= 300) && $shouldFallback && $backupKey !== '') {
            [$status, $data] = callGemini($backupKey, $model, $prompt);
        }
        if ($status < 200 || $status >= 300) {
            $errPayload = [
                'error' => 'Falha ao gerar legenda no Gemini.',
                'status' => $status,
            ];
            if (!empty($data['error']['status'])) {
                $errPayload['error_status'] = (string) $data['error']['status'];
            } elseif (!empty($data['error']['message'])) {
                $errPayload['error_status'] = substr((string) $data['error']['message'], 0, 120);
            }
            jsonResponse(502, $errPayload);
        }
        $rawText = (string) ($data['candidates'][0]['content']['parts'][0]['text'] ?? '');
        if (trim($rawText) === '') {
            jsonResponse(502, ['error' => 'Gemini retornou resposta vazia.']);
        }
        jsonResponse(200, ['caption' => stripMarkdown($rawText)]);
    } catch (Throwable $e) {
        jsonResponse(502, ['error' => $e->getMessage()]);
    }
}

if ($action === 'publish' && $method === 'POST') {
    @set_time_limit(90);
    requireAuthAndCsrf();
    $baseUrl = rtrim((string) ($config['public_base_url'] ?? ''), '/');
    if (!str_starts_with($baseUrl, 'https://')) {
        jsonResponse(500, ['error' => 'public_base_url inválida: deve iniciar com https://.']);
    }
    if (empty($_FILES['image'])) {
        jsonResponse(400, ['error' => 'Imagem JPEG obrigatória.']);
    }

    $mediaType = strtoupper(trim((string) ($_POST['media_type'] ?? 'FEED')));
    if (!in_array($mediaType, ['FEED', 'STORIES'], true)) {
        jsonResponse(400, ['error' => 'media_type inválido (use FEED ou STORIES).']);
    }

    $caption = $mediaType === 'STORIES'
        ? ''
        : stripMarkdown((string) ($_POST['caption'] ?? ''));

    [$filename, $destPath] = saveValidatedJpegUpload($_FILES['image'], $tmpDir);
    $publicUrl = $baseUrl . '/tmp/' . $filename;

    try {
        $result = publishToMeta($config, $publicUrl, $caption, $mediaType);
        jsonResponse(200, ['ok' => true, 'result' => $result]);
    } catch (Throwable $e) {
        jsonResponse(502, ['error' => $e->getMessage()]);
    } finally {
        if (is_file($destPath)) {
            @unlink($destPath);
        }
    }
}

jsonResponse(404, ['error' => 'Endpoint não encontrado.']);
