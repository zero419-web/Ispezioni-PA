<?php
// API di ricezione dei verbali di sopralluogo. Licenza: EUPL v1.2.
declare(strict_types=1);
require __DIR__ . '/lib.php';

const MAX_CHUNK = 1048576;
const MAX_FILE = 41943040;   // 40 MB
const MAX_TOTAL = 629145600; // 600 MB
const MAX_FILES = 70;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');

function reply(array $data, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}
function fail(string $message, int $status = 400, bool $retry = false): never
{
    reply(['ok' => false, 'error' => $message, 'retry' => $retry], $status);
}

/** Corpo in chiaro (app precedenti) oppure cifrato dal Service Worker con una chiave usa e getta. */
function corpo(int $max): string
{
    $raw = (string) file_get_contents('php://input', false, null, 0, $max + 29);
    $id = $_SERVER['HTTP_X_SCAMBIO'] ?? '';
    if ($id === '') return $raw;
    $file = preg_match('/^[0-9a-f]{32}$/D', $id) ? data_dir('scambi') . "/$id" : '';
    $key = $file && is_file($file) && filemtime($file) > time() - 300 ? file_get_contents($file) : false;
    if ($key === false || !unlink($file) || strlen($raw) < 28) fail('Scambio chiave scaduto: riprova.', 409, true);
    $plain = openssl_decrypt(substr($raw, 12, -16), 'aes-256-gcm', $key, OPENSSL_RAW_DATA,
        substr($raw, 0, 12), substr($raw, -16), $_SERVER['QUERY_STRING'] ?? '');
    if ($plain === false) fail('Cifratura non valida.');
    salva_criptato((string) ($_GET['id'] ?? ''), $raw);
    return $plain;
}

try {
    // Aperto dal browser su questo PC: pagina di prova
    if ($_SERVER['REQUEST_METHOD'] === 'GET' && locale_di_prova()) {
        // Pagina di PROVA: codice di test e file ricevuti in chiaro
        $e = fn(string $s) => htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
        $base = cartella_arrivi('decriptati');
        cartella_arrivi('criptati');
        $f = (string) ($_GET['f'] ?? '');
        if ($f !== '') {
            $file = realpath("$base/$f");
            if (!$file || !str_starts_with($file, realpath($base) . DIRECTORY_SEPARATOR) || !is_file($file)) { http_response_code(404); exit; }
            header('Content-Type: application/octet-stream');
            header('Content-Disposition: attachment; filename="' . str_replace('"', '_', basename($file)) . '"');
            header('X-Content-Type-Options: nosniff');
            readfile($file);
            exit;
        }
        header('Content-Type: text/html; charset=utf-8');
        $lista = array_reverse(glob("$base/*", GLOB_ONLYDIR) ?: []);
        echo '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Prova</title>';
        echo '<body style="font:16px system-ui;max-width:700px;margin:auto;padding:16px;overflow-wrap:anywhere">';
        echo '<h1>🧪 Ricevitore di prova</h1><p>Nel profilo dell’app scrivi una matricola qualsiasi e questo codice di invio:</p>';
        echo '<h2>' . $e(codice_prova()) . '</h2><p>Cartella: ' . $e(dirname($base)) . '</p><h2>📥 Ricevuti: ' . count($lista) . '</h2>';
        foreach ($lista as $dir) {
            echo '<p><b>' . $e(basename($dir)) . '</b><br>';
            foreach (array_diff(scandir($dir), ['.', '..']) as $nome) {
                echo '<a href="?f=' . $e(rawurlencode(basename($dir) . "/$nome")) . '">' . $e($nome) . '</a> (' . filesize("$dir/$nome") . ' byte)<br>';
            }
            echo '</p>';
        }
        exit;
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail('Metodo non ammesso', 405);
    if (!throttle()) fail('Troppi tentativi: riprova tra qualche minuto.', 429);

    $matricola = $_SERVER['HTTP_X_MATRICOLA'] ?? '';
    $token = $_SERVER['HTTP_X_TOKEN'] ?? '';
    $users = users();
    // Codice vuoto: invio accettato ma NON VERIFICATO, in un'area separata. SOPRALLUOGHI_SENZA_CODICE=0 lo spegne.
    $anonimo = $token === '' && getenv('SOPRALLUOGHI_SENZA_CODICE') !== '0' && preg_match(MATRICOLA_RE, $matricola);
    $area = fn(string $sub) => $anonimo ? panzer_dir($sub) : data_dir($sub);
    $chiave = $anonimo ? "nv_{$matricola}" : $matricola;
    $agent = $anonimo ? ['nome' => ''] : agente_valido($matricola, $token);
    if (!$agent) {
        throttle(true);
        fail('Matricola o codice di invio non validi.', 401);
    }

    $action = $_GET['a'] ?? '';
    if ($anonimo) {
        try { panzer_dir(); }
        catch (RuntimeException $e) {
            error_log('panzer: ' . $e->getMessage());
            fail('Server: cartella panzer_data non utilizzabile (vedi panzer.config.php).', 500, true);
        }
    }
    if ($anonimo && (($action === 'handshake' && !quota('chiavi', 1000)) || ($action === 'init' && !quota('invii', 30)))) {
        fail('Troppi invii senza codice: riprova più tardi.', 429);
    }
    if ($action === 'handshake') {
        $dir = data_dir('scambi');
        foreach (glob("$dir/*") ?: [] as $old) {
            if (filemtime($old) < time() - 300) @unlink($old);
        }
        $id = bin2hex(random_bytes(16));
        $key = random_bytes(32);
        if (file_put_contents("$dir/$id", $key) !== 32) fail('Scrittura non riuscita.', 507, true);
        reply(['ok' => true, 'scambio' => $id, 'chiave' => bin2hex($key)]);
    }
    if ($action === 'ping') reply(['ok' => true, 'ente' => $users['ente'] . ($anonimo ? ' (senza codice: non verificato)' : '')]);

    if ($action === 'init') {
        $raw = corpo(2097152);
        if (strlen($raw) > 2097152) fail('Verbale troppo grande.', 413);
        $body = json_decode($raw, true);
        $pratica = $body['pratica'] ?? null;
        $files = $body['files'] ?? null;
        $id = is_array($pratica) ? (string) ($pratica['id'] ?? '') : '';
        if (!preg_match(UUID_RE, $id) || !is_array($pratica['dati'] ?? null) || !is_array($files) || !$files || count($files) > MAX_FILES) {
            fail('Dati del verbale non validi.');
        }
        $clean = [];
        $total = 0;
        foreach ($files as $f) {
            $fid = (string) ($f['id'] ?? '');
            $size = (int) ($f['size'] ?? 0);
            $hash = (string) ($f['sha256'] ?? '');
            if (!preg_match(UUID_RE, $fid) || isset($clean[$fid]) || $size < 1 || $size > MAX_FILE || !preg_match('/^[0-9a-f]{64}$/D', $hash)) {
                fail('Allegato non valido.');
            }
            $total += $size;
            $clean[$fid] = [
                'id' => $fid, 'name' => safe_name((string) ($f['name'] ?? '')), 'size' => $size, 'sha256' => $hash,
                'mime' => mb_substr((string) ($f['mime'] ?? ''), 0, 100), 'kind' => mb_substr((string) ($f['kind'] ?? ''), 0, 20),
                'caption' => mb_substr((string) ($f['caption'] ?? ''), 0, 200), 'addedAt' => mb_substr((string) ($f['addedAt'] ?? ''), 0, 40),
                'gps' => is_array($f['gps'] ?? null) ? $f['gps'] : null,
            ];
        }
        if ($total > ($anonimo ? 104857600 : MAX_TOTAL)) fail('Allegati troppo grandi.', 413);
        if ($anonimo) {
            foreach (glob(panzer_dir('in_arrivo') . '/*', GLOB_ONLYDIR) ?: [] as $old) {
                if (filemtime($old) < time() - 86400) remove_tree($old);
            }
            if (tree_size(panzer_dir()) + $total > 2147483648) fail('Spazio per invii senza codice esaurito.', 507);
        }
        // L'identità dell'agente è quella autenticata, non quella dichiarata dal dispositivo
        $pratica['agente'] = is_array($pratica['agente'] ?? null) ? $pratica['agente'] : [];
        $pratica['agente']['matricola'] = $matricola;
        $pratica['agente']['nome'] = $anonimo
            ? 'NON VERIFICATO - ' . mb_substr((string) ($pratica['agente']['nome'] ?? ''), 0, 100)
            : $agent['nome'];
        $manifest = ['matricola' => $matricola, 'pratica' => $pratica, 'files' => $clean] + ($anonimo ? ['verificato' => false] : []);
        $manifest['impronta'] = hash('sha256', json_encode($manifest));

        locked($id, function () use ($id, $chiave, $manifest, $area) {
            $done = $area('ricevute') . "/$id";
            if (is_dir($done)) {
                $old = read_json("$done/manifest.json");
                if (($old['impronta'] ?? '') === $manifest['impronta']) {
                    reply(['ok' => true, 'receipt' => read_json("$done/ricevuta.json")]);
                }
                fail('Un verbale con questo identificativo è già stato acquisito.', 409);
            }
            $dir = $area('in_arrivo') . "/{$chiave}_$id";
            if (is_dir($dir) && (read_json("$dir/manifest.json")['impronta'] ?? '') !== $manifest['impronta']) remove_tree($dir);
            $area("in_arrivo/{$chiave}_$id/files");
            write_json("$dir/manifest.json", $manifest);
            clearstatcache();
            $offsets = [];
            foreach ($manifest['files'] as $fid => $_) {
                $offsets[$fid] = is_file("$dir/files/$fid") ? filesize("$dir/files/$fid") : 0;
            }
            reply(['ok' => true, 'offsets' => (object) $offsets]);
        });
    }

    $id = (string) ($_GET['p'] ?? '');
    if (!preg_match(UUID_RE, $id)) fail('Identificativo non valido.');
    $dir = $area('in_arrivo') . "/{$chiave}_$id";

    if ($action === 'chunk') {
        $fid = (string) ($_GET['f'] ?? '');
        $offset = (int) ($_GET['offset'] ?? -1);
        $bytes = corpo(MAX_CHUNK);
        if ($bytes === '' || strlen($bytes) > MAX_CHUNK) fail('Blocco non valido.', 413);
        locked($id, function () use ($dir, $fid, $offset, $bytes) {
            $meta = preg_match(UUID_RE, $fid) ? (read_json("$dir/manifest.json")['files'][$fid] ?? null) : null;
            if (!$meta) fail('Invio non inizializzato.', 409, true);
            $path = "$dir/files/$fid";
            clearstatcache();
            $size = is_file($path) ? filesize($path) : 0;
            if ($offset !== $size) reply(['ok' => true, 'offset' => $size]);
            if ($size + strlen($bytes) > $meta['size']) fail('File più grande del dichiarato.');
            if (file_put_contents($path, $bytes, FILE_APPEND) !== strlen($bytes)) fail('Scrittura non riuscita.', 507, true);
            reply(['ok' => true, 'offset' => $size + strlen($bytes)]);
        });
    }

    if ($action === 'commit') {
        locked($id, function () use ($dir, $id, $matricola, $area, $anonimo) {
            $done = $area('ricevute') . "/$id";
            if (is_file("$done/ricevuta.json") && (read_json("$done/manifest.json")['matricola'] ?? '') === $matricola) {
                reply(['ok' => true, 'receipt' => read_json("$done/ricevuta.json")]);
            }
            $manifest = read_json("$dir/manifest.json");
            if (!$manifest) fail('Invio non inizializzato.', 409, true);
            clearstatcache();
            foreach ($manifest['files'] as $fid => $meta) {
                $path = "$dir/files/$fid";
                if (!is_file($path) || filesize($path) !== $meta['size']) fail('Invio incompleto.', 409, true);
                if (hash_file('sha256', $path) !== $meta['sha256']) {
                    unlink($path);
                    fail("Impronta non corrispondente per {$meta['name']}: verrà ritrasmesso.", 409, true);
                }
            }
            $numero = locked($anonimo ? 'numerazione-nv' : 'numerazione', function () use ($area, $anonimo) {
                $file = $area('') . '/contatore.json';
                $counter = read_json($file);
                $year = date('Y');
                $counter[$year] = ($counter[$year] ?? 0) + 1;
                write_json($file, $counter);
                return $anonimo ? sprintf('NV-%06d', array_sum($counter)) : sprintf('SOP-%s-%06d', $year, $counter[$year]);
            });
            $receipt = ['numero' => $numero, 'ricevutaIl' => date('c'), 'sha256' => $manifest['impronta']];
            write_json("$dir/ricevuta.json", $receipt);
            if (!rename($dir, $done)) fail('Archiviazione non riuscita.', 500, true);
            copia_leggibile($done, !$anonimo);
            reply(['ok' => true, 'receipt' => $receipt]);
        });
    }

    fail('Azione sconosciuta.', 404);
} catch (Throwable $e) {
    error_log('sopralluoghi: ' . $e->getMessage());
    fail('Errore interno del server.', 500, true);
}
