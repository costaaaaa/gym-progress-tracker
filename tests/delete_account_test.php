<?php
// Eseguito da tests/delete_account.sh (serve un database con lo schema del repo).
// Argomenti: cartella backend da provare, fase.
//
// user/delete.php risponde 400 «Password non corretta» (e conta un tentativo nel contatore della password) solo quando
// la password è sbagliata. Se con la password giusta il database fallisce, risponde 500 con il testo di errore del
// server e non conta nulla: l'utente non ha sbagliato la password. L'errore del database si provoca con un trigger
// BEFORE DELETE su gym_users, creato e tolto sul MySQL usa e getta.
$backend = $argv[1];
require $backend . '/config/database.php';
require $backend . '/config/api_helpers.php';
require __DIR__ . '/lib/http_test.php';
require __DIR__ . '/lib/server_test.php';

const PORT_A = 8097;
const LOG_A = '/tmp/da-a.log';
const PW = 'Prova!DeleteAccount2026';
const TRIGGER = 'da_blocca_eliminazione';

putenv('MAIL_DRIVER=log');

startServer($backend, PORT_A, LOG_A, []);

$conn = (new Database())->getConnection();

function scalar($query, $params = [])
{
    global $conn;
    return dbScalar($conn, $query, $params);
}
function sql($query, $params = [])
{
    global $conn;
    dbSql($conn, $query, $params);
}
function api($method, $path, $auth = null, $body = null, $extra = [])
{
    return httpApi(PORT_A, $method, $path, $auth, $body, $extra);
}
// Account di prova con una scheda di due giorni, ognuno con un esercizio. Ritorna ['id' =>, 'bearer' =>, 'plan' =>]
function newUser($name)
{
    global $conn;
    sql("INSERT INTO gym_users (username, email, password, tier) VALUES (?, ?, ?, 'plus')",
        [$name, "$name@example.test", password_hash(PW, PASSWORD_DEFAULT)]);
    $id = (int) $conn->lastInsertId();
    $token = bin2hex(random_bytes(16));
    sql("INSERT INTO gym_api_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 DAY))", [$id, hash('sha256', $token)]);
    $exercise = (int) scalar("SELECT id FROM gym_exercises ORDER BY id LIMIT 1");
    sql("INSERT INTO gym_workout_plans (user_id, name, is_active) VALUES (?, 'Scheda', 1)", [$id]);
    $plan = (int) $conn->lastInsertId();
    foreach (['A', 'B'] as $i => $day) {
        sql("INSERT INTO gym_workout_days (plan_id, name, day_order) VALUES (?, ?, ?)", [$plan, $day, $i + 1]);
        sql("INSERT INTO gym_workout_exercises (day_id, exercise_id, position, rest) VALUES (?, ?, 1, 60)", [(int) $conn->lastInsertId(), $exercise]);
    }
    return ['id' => $id, 'bearer' => $token, 'plan' => $plan];
}
function userExists($u)
{
    return (int) scalar("SELECT COUNT(*) FROM gym_users WHERE id = ?", [$u['id']]) === 1;
}
// Scheda, giorni ed esercizi dell'utente: 1 + 2 + 2 finché i dati ci sono
function planRows($u)
{
    return (int) scalar("SELECT COUNT(*) FROM gym_workout_plans WHERE id = ?", [$u['plan']])
        + (int) scalar("SELECT COUNT(*) FROM gym_workout_days WHERE plan_id = ?", [$u['plan']])
        + (int) scalar("SELECT COUNT(*) FROM gym_workout_exercises e JOIN gym_workout_days d ON d.id = e.day_id WHERE d.plan_id = ?", [$u['plan']]);
}
// Tentativi sbagliati contati per l'utente (stessa chiave di backend/lib/password_check.php)
function attempts($u)
{
    return (int) scalar("SELECT COALESCE(SUM(attempts), 0) FROM gym_rate_limits WHERE rate_key = ? AND expires_at > NOW()", ['password:user:' . $u['id']]);
}
function deleteAccount($u, $password)
{
    return api('POST', '/api/user/delete.php', $u, ['password' => $password]);
}

echo "Password sbagliata\n";
$u = newUser('daWrong');
[$code, $res] = deleteAccount($u, 'Sbagliata!2026');
check('400 con il testo «Password non corretta»', $code === 400 && ($res['success'] ?? null) === false
    && ($res['message'] ?? '') === "Password non corretta. Impossibile eliminare l'account.", "codice $code: " . json_encode($res));
check('il tentativo è contato: un tentativo in più', attempts($u) === 1, 'tentativi ' . attempts($u));
check('l\'account e i dati ci sono ancora', userExists($u) && planRows($u) === 5, 'righe ' . planRows($u));

echo "Password giusta, ma il database rifiuta l'eliminazione\n";
$u = newUser('daDbError');
// Un tentativo sbagliato prima: il contatore parte da 1, così «fermo» non può essere un contatore azzerato
deleteAccount($u, 'Sbagliata!2026');
check('prima dell\'errore il contatore è a 1', attempts($u) === 1, 'tentativi ' . attempts($u));
$conn->exec("CREATE TRIGGER " . TRIGGER . " BEFORE DELETE ON gym_users FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'eliminazione bloccata dal test'");
[$code, $res] = deleteAccount($u, PW);
check('500 con il testo di errore del server, non «Password non corretta»', $code === 500 && ($res['success'] ?? null) === false
    && ($res['message'] ?? '') === 'Errore interno del server.', "codice $code: " . json_encode($res));
check('nessun tentativo contato e contatore non azzerato: la password era giusta', attempts($u) === 1, 'tentativi ' . attempts($u));
check('l\'account e i dati ci sono ancora (nessuna eliminazione parziale)', userExists($u) && planRows($u) === 5, 'righe ' . planRows($u));
check('l\'errore è nel log del server', str_contains((string) @file_get_contents(LOG_A), 'eliminazione bloccata dal test'), '');

echo "Tolto l'errore, la stessa richiesta elimina l'account\n";
$conn->exec("DROP TRIGGER " . TRIGGER);
[$code, $res] = deleteAccount($u, PW);
check('200, account e dati eliminati', $code === 200 && ($res['success'] ?? null) === true && !userExists($u) && planRows($u) === 0, "codice $code: " . json_encode($res));

echo "User::deleteAccount() senza un utente da eliminare\n";
// Un id mancante o un utente che non c'è non sono una password sbagliata: eccezione, non false
require_once $backend . '/models/User.php';
function throwsOnDelete($id)
{
    global $conn;
    $user = new User($conn);
    $user->id = $id;
    try {
        $result = $user->deleteAccount(PW);
        return 'ritorna ' . var_export($result, true);
    } catch (Exception $e) {
        return 'eccezione';
    }
}
$missing = throwsOnDelete(null);
check('senza id lancia un\'eccezione', $missing === 'eccezione', $missing);
$ghost = throwsOnDelete(2000000000);
check('con un utente che non c\'è lancia un\'eccezione', $ghost === 'eccezione', $ghost);

finishTest();
