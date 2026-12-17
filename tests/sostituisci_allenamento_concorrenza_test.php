<?php
// Eseguito da tests/sostituisci_allenamento_concorrenza.sh (serve un database con lo schema del repo).
// Argomenti: cartella backend da provare, fase.
//
// workout/record_workout.php con replaces_workout_id, con altre richieste dello stesso utente in corso. Ordine dei lock di
// ogni salvataggio: se c'è exercise_bars prima la riga dell'utente in gym_users (FOR UPDATE), poi la riga di gamification, e
// tutto quello che la transazione legge viene dopo (senza exercise_bars la gamification è la prima istruzione). Il motivo
// dell'ordine, misurato su MySQL 9.7 con performance_schema.data_locks: l'INSERT che prende il lock di gamification
// prende anche un lock condiviso (S,REC_NOT_GAP) sulla riga dell'utente in gym_users; l'INSERT in gym_workout_history no.
// Con la gamification per prima e poi gym_users FOR UPDATE, due richieste dello stesso utente vanno in deadlock.
// Una seconda connessione tiene il lock di gamification mentre la sostituzione parte e aspetta; quando lo rilascia
// (dopo aver salvato un altro allenamento, o cancellato quello da sostituire) la sostituzione deve vederlo. Lo stesso per
// workout_history/delete.php (404 se l'allenamento è sparito nel frattempo). In più, richieste insieme con exercise_bars
// (sostituzione e salvataggi normali) non vanno in deadlock.
$backend = $argv[1];
require $backend . '/config/database.php';
require __DIR__ . '/lib/http_test.php';
require __DIR__ . '/lib/server_test.php';

const PORT_A = 8114;
const LOG_A = '/tmp/so-c.log';

putenv('RL_WORKOUT_SAVE_USER_MAX=1000');
putenv('MAIL_DRIVER=log');

startServer($backend, PORT_A, LOG_A, ['PHP_CLI_SERVER_WORKERS' => '6']);

$conn = (new Database())->getConnection();
// Seconda connessione (un'altra richiesta dello stesso utente)
$other = (new Database())->getConnection();

function scalar($query, $params = [])
{
    global $conn;
    return dbScalar($conn, $query, $params);
}
function rows($query, $params = [])
{
    global $conn;
    return dbRows($conn, $query, $params);
}
function sql($query, $params = [])
{
    global $conn;
    dbSql($conn, $query, $params);
}
function api($method, $path, $auth = null, $body = null)
{
    return httpApi(PORT_A, $method, $path, $auth, $body);
}
function newUser($name)
{
    global $conn;
    sql("INSERT INTO gym_users (username, email, password, tier) VALUES (?, ?, ?, 'pro')",
        [$name, "$name@example.test", password_hash('Prova!Sostituisci2026', PASSWORD_DEFAULT)]);
    $id = (int) $conn->lastInsertId();
    $token = bin2hex(random_bytes(16));
    sql("INSERT INTO gym_api_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 DAY))", [$id, hash('sha256', $token)]);
    return ['id' => $id, 'bearer' => $token];
}
function exerciseId($n)
{
    return (int) scalar("SELECT id FROM gym_exercises ORDER BY id LIMIT 1 OFFSET " . (int) $n);
}
// Un giorno di scheda attiva con 3 serie dell'esercizio: le sessioni con scheda danno gli XP di sessione
function makeDay($user, $exerciseId)
{
    $plan = api('POST', '/api/workout/create_plan.php', $user, ['name' => 'Scheda sostituzione'])[1]['plan']['id'];
    api('POST', '/api/workout/activate_plan.php', $user, ['plan_id' => $plan]);
    $day = api('POST', '/api/workout/create_days.php', $user, ['plan_id' => $plan, 'days' => [['name' => 'Giorno 1']]])[1]['days'][0]['id'];
    $planned = [];
    for ($i = 1; $i <= 3; $i++) $planned[] = ['set_number' => $i, 'kind' => 'working', 'reps_min' => 10, 'reps_max' => 10];
    api('POST', '/api/workout/add_exercise.php', $user, ['day_id' => $day, 'exercise_id' => $exerciseId, 'planned_sets' => $planned, 'rest' => 60]);
    return (int) $day;
}
function sets($exerciseId, $n, $weight, $reps, $dayId)
{
    $out = [];
    for ($i = 1; $i <= $n; $i++) $out[] = ['exercise_id' => $exerciseId, 'day_id' => $dayId, 'set_number' => $i, 'weight' => $weight, 'reps' => $reps];
    return $out;
}
function saveBody(array $records, array $extra = [], $minutesAgo = 30)
{
    return ['workout_records' => $records, 'start_time' => gmdate('Y-m-d\TH:i:s\Z', time() - $minutesAgo * 60), 'duration_seconds' => 1500] + $extra;
}
function record($user, array $records, array $extra = [], $minutesAgo = 30)
{
    return api('POST', '/api/workout/record_workout.php', $user, saveBody($records, $extra, $minutesAgo));
}

// Aspetta (al massimo 10 s) che almeno una richiesta sia ferma su un lock del database
function waitForLockWait()
{
    for ($i = 0; $i < 100; $i++) {
        if ((int) scalar("SELECT COUNT(*) FROM performance_schema.data_lock_waits") > 0) return true;
        usleep(100000);
    }
    return false;
}

$e0 = exerciseId(0);

echo "Un altro salvataggio dello stesso utente fa commit mentre la sostituzione aspetta il lock\n";
$u = newUser('soconc1');
$day = makeDay($u, $e0);
$a = record($u, sets($e0, 3, 20, 10, $day), [], 90);
check('(prova) A salvato, con gli XP di sessione', $a[0] === 201 && ($a[1]['xp_session_awarded'] ?? null) === true, $a[2]);
$idA = (int) ($a[1]['id'] ?? 0);

$other->beginTransaction();
$other->query("SELECT * FROM gym_user_gamification WHERE user_id = {$u['id']} FOR UPDATE");
$r = startPost(PORT_A, '/api/workout/record_workout.php', saveBody(sets($e0, 4, 30, 8, $day), ['replaces_workout_id' => $idA], 30), $u, 0.0, 60);
check('(prova) la sostituzione aspetta un lock', waitForLockWait());
// L'altra richiesta: un allenamento C di 15 minuti prima di A... con i suoi XP di sessione, già scritto e confermato
dbSql($other, "INSERT INTO gym_workout_history (user_id, date, time_zone, duration_seconds) SELECT user_id, DATE_ADD(date, INTERVAL 5 MINUTE), time_zone, 1500 FROM gym_workout_history WHERE id = ?", [$idA]);
$idC = (int) $other->lastInsertId();
dbSql($other, "INSERT INTO gym_workout_sets (workout_history_id, exercise_id, set_number, weight, reps) VALUES (?, ?, 1, 10, '10')", [$idC, $e0]);
dbSql($other, "INSERT INTO gym_workout_rewards (workout_id, user_id, xp_general, xp_session) VALUES (?, ?, 0, 1)", [$idC, $u['id']]);
$other->commit();
$res = waitPost($r);
check('la sostituzione riesce (201) e dice di aver sostituito A', $res[0] === 201 && ($res[1]['replaced_workout_id'] ?? null) === $idA, $res[2]);
check('vede C: sessioni = B + C', ($res[1]['total_sessions'] ?? null) === 2, $res[2]);
check('vede C: la pausa fra due sessioni con XP vale, B non ne dà una seconda volta',
    ($res[1]['xp_session_awarded'] ?? null) === false && ($res[1]['xp_session_reason'] ?? null) === 'cooldown', $res[2]);
check('in storico ci sono B e C, non A', count(rows("SELECT id FROM gym_workout_history WHERE user_id = ? AND id IN (?, ?)", [$u['id'], $idA, $idC])) === 1
    && (int) scalar("SELECT COUNT(*) FROM gym_workout_history WHERE user_id = ?", [$u['id']]) === 2);

echo "Un'altra richiesta cancella A mentre la sostituzione aspetta il lock\n";
$v = newUser('soconc2');
$dayV = makeDay($v, $e0);
$a = record($v, sets($e0, 3, 20, 10, $dayV));
$idA = (int) ($a[1]['id'] ?? 0);
$other->beginTransaction();
$other->query("SELECT * FROM gym_user_gamification WHERE user_id = {$v['id']} FOR UPDATE");
$r = startPost(PORT_A, '/api/workout/record_workout.php', saveBody(sets($e0, 4, 30, 8, $dayV), ['replaces_workout_id' => $idA]), $v, 0.0, 60);
check('(prova) la sostituzione aspetta un lock', waitForLockWait());
dbSql($other, "DELETE FROM gym_workout_history WHERE id = ?", [$idA]);
$other->commit();
$res = waitPost($r);
check('la sostituzione riesce (201)', $res[0] === 201 && ($res[1]['success'] ?? null) === true, $res[2]);
check('replaced_workout_id è null: l\'ha cancellato l\'altra richiesta', array_key_exists('replaced_workout_id', $res[1] ?? []) && $res[1]['replaced_workout_id'] === null, $res[2]);
check('in storico c\'è solo B', (int) scalar("SELECT COUNT(*) FROM gym_workout_history WHERE user_id = ?", [$v['id']]) === 1);

echo "workout_history/delete.php: un'altra richiesta cancella l'allenamento mentre aspetta il lock\n";
$z = newUser('soconc4');
$dayZ = makeDay($z, $e0);
$a = record($z, sets($e0, 3, 20, 10, $dayZ));
$idA = (int) ($a[1]['id'] ?? 0);
$gamBefore = rows("SELECT total_xp, level, lifetime_volume_kg FROM gym_user_gamification WHERE user_id = ?", [$z['id']]);
$other->beginTransaction();
$other->query("SELECT * FROM gym_user_gamification WHERE user_id = {$z['id']} FOR UPDATE");
$r = startPost(PORT_A, '/api/workout_history/delete.php', ['id' => $idA], $z, 0.0, 60);
check('(prova) la cancellazione aspetta un lock', waitForLockWait());
dbSql($other, "DELETE FROM gym_workout_history WHERE id = ?", [$idA]);
$other->commit();
$res = waitPost($r);
check('404 come per un allenamento già cancellato prima di chiamare', $res[0] === 404 && ($res[1]['success'] ?? null) === false, $res[2]);
$again = api('POST', '/api/workout_history/delete.php', $z, ['id' => $idA]);
check('(confronto) la stessa chiamata dopo, senza concorrenza: 404 uguale', $again[0] === 404 && ($again[1]['message'] ?? null) === ($res[1]['message'] ?? 'x'), $again[2]);
check('XP, livello e volume non toccati dalla richiesta rifiutata', rows("SELECT total_xp, level, lifetime_volume_kg FROM gym_user_gamification WHERE user_id = ?", [$z['id']]) === $gamBefore);

echo "Sostituzione e salvataggio normale dello stesso utente, insieme, con la scelta del bilanciere\n";
// La sostituzione e il salvataggio che scrivono la scelta del bilanciere (gym_users FOR UPDATE) senza un ordine dei lock in comune
// vanno in deadlock (1213, risposta 500): qui partono nello stesso istante, più volte
$w = newUser('soconc3');
$dayW = makeDay($w, $e0);
$bars = ['exercise_bars' => [(string) $e0 => 'ez']];
$deadlocks = 0;
$statuses = [];
// Un'attesa di mezzo secondo subito dopo l'INSERT dell'allenamento tiene aperta la finestra in cui i salvataggi si
// sovrappongono: senza, le richieste finiscono prima di incontrarsi
sql("CREATE TRIGGER zz_slow_history AFTER INSERT ON gym_workout_history FOR EACH ROW DO SLEEP(0.5)");
for ($round = 0; $round < 4; $round++) {
    $a = record($w, sets($e0, 3, 20, 10, $dayW), [], 200 - $round);
    $idA = (int) ($a[1]['id'] ?? 0);
    $go = microtime(true) + 1.0;
    $handles = [
        startPost(PORT_A, '/api/workout/record_workout.php', saveBody(sets($e0, 3, 25, 10, $dayW), $bars + ['replaces_workout_id' => $idA]), $w, $go, 60),
        startPost(PORT_A, '/api/workout/record_workout.php', saveBody(sets($e0, 3, 22, 10, $dayW), $bars), $w, $go, 60),
        startPost(PORT_A, '/api/workout/record_workout.php', saveBody(sets($e0, 3, 23, 10, $dayW), $bars), $w, $go, 60),
    ];
    foreach ($handles as $h) {
        $x = waitPost($h);
        $statuses[] = $x[0];
        if ($x[0] !== 201) $deadlocks++;
    }
}
sql("DROP TRIGGER zz_slow_history");
check('12 richieste insieme: tutte 201, nessun deadlock', $deadlocks === 0, implode(',', array_count_values($statuses) ? array_map(fn($k, $v) => "$k x$v", array_keys(array_count_values($statuses)), array_count_values($statuses)) : []));
$log = (string) @file_get_contents(LOG_A);
check('nel log del server nessun «Deadlock»', strpos($log, 'Deadlock') === false, implode(' | ', array_slice(array_filter(explode("\n", $log), fn($l) => stripos($l, 'Error in record_workout') !== false || stripos($l, 'eadlock') !== false), 0, 3)));

finishTest();
