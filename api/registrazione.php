<?php
// Pagina dedicata alla registrazione account (Ufficio e Agente).
// Da posizionare nella stessa cartella di lib.php e ufficio.php.
// Licenza: EUPL v1.2.
declare(strict_types=1);
require __DIR__ . '/lib.php';

session_start([
    'name' => 'sop_ufficio',
    'cookie_httponly' => true,
    'cookie_samesite' => 'Strict',
    'cookie_secure' => !empty($_SERVER['HTTPS']),
    'use_strict_mode' => true,
]);
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; base-uri 'none'");

function e(mixed $v): string
{
    return htmlspecialchars(is_array($v) ? implode('; ', array_map('strval', $v)) : (string) $v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

$users = users();
$error = '';
$created = null;
$post = $_SERVER['REQUEST_METHOD'] === 'POST';

if ($post && isset($_POST['register'])) {
    $role = (string) ($_POST['role'] ?? 'ufficio');
    $account = trim((string) ($_POST['utente'] ?? ''));
    $nome = trim((string) ($_POST['nome'] ?? ''));
    $pass = (string) ($_POST['password'] ?? '');
    $pass2 = (string) ($_POST['password_confirm'] ?? '');

    if (!throttle()) {
        $error = 'Troppi tentativi: riprova tra qualche minuto.';
    } elseif (!preg_match(MATRICOLA_RE, $account) || $account === '.' || $account === '..') {
        $error = 'Identificativo non valido (usa solo lettere, numeri, ., _, - fino a 30 caratteri).';
    } elseif ($role === 'ufficio') {
        if (isset($users['ufficio'][$account])) {
            $error = 'Questo nome utente ufficio esiste già.';
        } elseif (strlen($pass) < 6) {
            $error = 'La password deve essere di almeno 6 caratteri.';
        } elseif ($pass !== $pass2) {
            $error = 'Le password non coincidono.';
        } else {
            $users['ufficio'][$account] = password_hash($pass, PASSWORD_DEFAULT);
            write_json(data_dir() . '/utenti.json', $users);
            $created = [
                'tipo' => 'Ufficio',
                'id' => $account,
                'info' => 'Account creato con la password che hai scelto. Ora puoi accedere dalla pagina dell’ufficio.',
                'token' => '',
            ];
        }
    } elseif ($role === 'agente') {
        if ($nome === '') {
            $error = 'Inserisci Cognome e Nome per registrare un agente.';
        } elseif (isset($users['agenti'][$account])) {
            $error = 'Questa matricola agente esiste già.';
        } else {
            $token = implode('-', str_split(strtoupper(bin2hex(random_bytes(10))), 5));
            $users['agenti'][$account] = [
                'nome' => $nome,
                'token_sha256' => hash('sha256', $token),
            ];
            write_json(data_dir() . '/utenti.json', $users);
            $created = [
                'tipo' => 'Agente',
                'id' => $account,
                'info' => 'Salva subito questo codice di invio (X-Token): viene mostrato una sola volta.',
                'token' => $token,
            ];
        }
    } else {
        $error = 'Ruolo non valido.';
    }
}
?>
<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Registrazione Account</title>
<style>
*{box-sizing:border-box}
body{font:15px/1.5 system-ui,sans-serif;margin:0;background:#f2f5f9;color:#15233b}
header{background:#0b2f5b;color:#fff;padding:12px 20px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
header h1{font-size:1.05rem;margin:0}
header a{color:#fff;text-decoration:none;font-size:.9rem;border:1px solid rgba(255,255,255,.4);padding:6px 12px;border-radius:8px}
main{max-width:460px;margin:40px auto;padding:0 16px}
.card{background:#fff;border:1px solid #d8e0ea;border-radius:12px;padding:20px;margin-bottom:16px}
h2{margin:0 0 12px;font-size:1.2rem}
label{display:block;font-weight:600;font-size:.9rem;margin:10px 0 4px}
input,select,button{width:100%;font:inherit;padding:9px 12px;border-radius:8px;border:1px solid #a9b9cf;background:#fff;color:#15233b}
button.primary{margin-top:16px;background:#1556b0;border-color:#1556b0;color:#fff;cursor:pointer;font-weight:600}
.err{color:#b3261e;background:#fce8e6;padding:10px 12px;border-radius:8px;margin-bottom:12px}
.ok{color:#137333;background:#e6f4ea;padding:12px;border-radius:8px;margin-bottom:12px}
.hint{color:#54657e;font-size:.82rem;margin:4px 0 0}
.code{display:block;margin-top:8px;padding:10px;background:#fff;border:1px dashed #137333;border-radius:6px;font-family:monospace;font-size:1rem;word-break:break-all}
.links{text-align:center;margin-top:12px}
.links a{color:#1556b0}
</style>
</head>
<body>
<header>
  <h1><?= e($users['ente']) ?> — Registrazione</h1>
  <a href="ufficio.php">Vai all’accesso ufficio</a>
</header>
<main>
  <?php if ($error): ?><div class="err"><?= e($error) ?></div><?php endif ?>

  <?php if ($created): ?>
    <div class="ok">
      <strong>Account <?= e($created['tipo']) ?> registrato:</strong> <code><?= e($created['id']) ?></code><br>
      <?= e($created['info']) ?>
      <?php if ($created['token'] !== ''): ?>
        <span class="code"><?= e($created['token']) ?></span>
      <?php endif ?>
    </div>
  <?php endif ?>

  <form method="post" class="card">
    <h2>Crea un nuovo account</h2>

    <label for="role">Tipo di account</label>
    <select id="role" name="role">
      <option value="ufficio"<?= (($_POST['role'] ?? 'ufficio') === 'ufficio') ? ' selected' : '' ?>>Ufficio (accesso a ufficio.php)</option>
      <option value="agente"<?= (($_POST['role'] ?? '') === 'agente') ? ' selected' : '' ?>>Agente (invio verbali via API)</option>
    </select>

    <label for="utente">Nome utente / Matricola</label>
    <input id="utente" name="utente" placeholder="es. admin oppure AG001" value="<?= e($_POST['utente'] ?? '') ?>" required autocomplete="username">
    <p class="hint">Solo lettere, numeri, punto, trattino o underscore (max 30 caratteri).</p>

    <label for="nome">Cognome e Nome <small>(obbligatorio solo per Agente)</small></label>
    <input id="nome" name="nome" placeholder="es. Rossi Mario" value="<?= e($_POST['nome'] ?? '') ?>">

    <label for="password">Password <small>(solo per Ufficio, min. 6 caratteri)</small></label>
    <input id="password" name="password" type="password" placeholder="Password" autocomplete="new-password">

    <label for="password_confirm">Conferma Password <small>(solo per Ufficio)</small></label>
    <input id="password_confirm" name="password_confirm" type="password" placeholder="Ripeti la password" autocomplete="new-password">

    <button class="primary" name="register" value="1">Registra account</button>
  </form>

  <p class="links"><a href="ufficio.php">Hai già un account? Accedi a ufficio.php</a></p>
</main>
</body>
</html>
