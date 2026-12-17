<?php
// Eseguito da tests/sostituisci_allenamento_rollback.sh (serve un database con lo schema del repo).
// Argomenti: cartella backend da provare, fase.
//
// Un errore dentro la transazione di workout/record_workout.php dopo la cancellazione dell'allenamento sostituito
// (replaces_workout_id) deve lasciare tutto com'era: il vecchio con le sue serie, i premi e i totali di gamification,
// nessun allenamento nuovo. Con le API non si può far fallire un salvataggio dopo la validazione: l'errore è un trigger
// sulla tabella dei premi (gym_workout_rewards), che apply_workout_gamification scrive dopo la cancellazione.
$backend = $argv[1];
require $backend . '/config/database.php';
require __DIR__ . '/lib/http_test.php';
require __DIR__ . '/lib/server_test.php';

const PORT_A = 8113;

putenv('RL_WORKOUT_SAVE_USER_MAX=1000');
putenv('MAIL_DRIVER=log');

startServer($backend, PORT_A, '/tmp/so-a.log', []);

$conn = (new Database())->getConnection();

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
// Account di prova (livello Pro: salvare senza giorno di scheda non dà 403). Ritorna ['id' =>, 'bearer' =>]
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
// Un giorno di scheda attiva dell'utente con 3 serie dell'esercizio (le sessioni con scheda danno gli XP di sessione e la
// chiusura della settimana: l'allenamento da proteggere ha così premi di ogni tabella). Ritorna l'id del giorno.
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
function record($user, array $records, array $extra = [])
{
    $start = gmdate('Y-m-d\TH:i:s\Z', time() - 1800);
    return api('POST', '/api/workout/record_workout.php', $user, ['workout_records' => $records, 'start_time' => $start, 'duration_seconds' => 1500] + $extra);
}
function sets($exerciseId, $n, $weight, $reps, $dayId)
{
    $out = [];
    for ($i = 1; $i <= $n; $i++) $out[] = ['exercise_id' => $exerciseId, 'day_id' => $dayId, 'set_number' => $i, 'weight' => $weight, 'reps' => $reps];
    return $out;
}
// Tutto quello che il salvataggio di un allenamento scrive per l'utente, com'è nel database adesso
function snapshot($userId)
{
    return [
        'history'   => rows("SELECT id, date, notes, idempotency_key FROM gym_workout_history WHERE user_id = ? ORDER BY id", [$userId]),
        'sets'      => rows("SELECT s.id, s.workout_history_id, s.exercise_id, s.set_number, s.weight, s.reps, s.is_warmup FROM gym_workout_sets s JOIN gym_workout_history h ON h.id = s.workout_history_id WHERE h.user_id = ? ORDER BY s.id", [$userId]),
        'rewards'   => rows("SELECT workout_id, xp_general, xp_session FROM gym_workout_rewards WHERE user_id = ? ORDER BY workout_id", [$userId]),
        'ex_rewards' => rows("SELECT workout_id, exercise_id, xp, is_pr FROM gym_workout_exercise_rewards WHERE user_id = ? ORDER BY workout_id, exercise_id", [$userId]),
        'gam'       => rows("SELECT total_xp, level, lifetime_volume_kg, current_streak_weeks, longest_streak_weeks, last_completed_week, streak_floor_weeks, last_xp_session_at FROM gym_user_gamification WHERE user_id = ?", [$userId]),
        'ex_gam'    => rows("SELECT exercise_id, xp, level FROM gym_exercise_gamification WHERE user_id = ? ORDER BY exercise_id", [$userId]),
        'weeks'     => rows("SELECT * FROM gym_streak_weeks WHERE user_id = ? ORDER BY 1, 2", [$userId]),
        'ach'       => rows("SELECT achievement_key FROM gym_achievements WHERE user_id = ? ORDER BY achievement_key", [$userId]),
    ];
}

$e0 = exerciseId(0);
$t = newUser('sorollback');
$day = makeDay($t, $e0);

echo "Errore dopo la cancellazione del vecchio\n";
$a = record($t, sets($e0, 3, 20, 10, $day), ['idempotency_key' => 'rollback-A-0001']);
check('(prova) A salvato', $a[0] === 201, $a[2]);
$idA = (int) ($a[1]['id'] ?? 0);
$before = snapshot($t['id']);
check('(prova) A ha serie, premi e totali da proteggere', count($before['sets']) === 3 && count($before['rewards']) === 1 && ((int) $before['gam'][0]['total_xp']) > 0 && count($before['ex_rewards']) === 1,
    json_encode($before));

sql("CREATE TRIGGER zz_rewards_fail BEFORE INSERT ON gym_workout_rewards FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'prova'");
$r = record($t, sets($e0, 4, 30, 8, $day), ['idempotency_key' => 'rollback-B-0001', 'replaces_workout_id' => $idA]);
sql("DROP TRIGGER zz_rewards_fail");
check('risposta 500 di errore', $r[0] === 500 && ($r[1]['success'] ?? null) === false, $r[2]);
$after = snapshot($t['id']);
check('A c\'è ancora, con le sue serie', $after['history'] === $before['history'] && $after['sets'] === $before['sets'], json_encode($after['history']));
check('premi di A e totali di gamification com\'erano (XP, volume, livello, streak, esercizio)',
    $after['rewards'] === $before['rewards'] && $after['ex_rewards'] === $before['ex_rewards'] && $after['gam'] === $before['gam']
    && $after['ex_gam'] === $before['ex_gam'] && $after['weeks'] === $before['weeks'] && $after['ach'] === $before['ach'],
    json_encode([$before['gam'], $after['gam']]));
check('nessun allenamento nuovo', (int) scalar("SELECT COUNT(*) FROM gym_workout_history WHERE user_id = ?", [$t['id']]) === 1);
check('la chiave del nuovo non è stata consumata', scalar("SELECT COUNT(*) FROM gym_workout_history WHERE user_id = ? AND idempotency_key = 'rollback-B-0001'", [$t['id']]) == 0);

echo "Tolto l'errore, lo stesso invio riesce\n";
$r = record($t, sets($e0, 4, 30, 8, $day), ['idempotency_key' => 'rollback-B-0001', 'replaces_workout_id' => $idA]);
check('201 con replaced_workout_id = A', $r[0] === 201 && ($r[1]['replaced_workout_id'] ?? null) === $idA, $r[2]);
$idB = (int) ($r[1]['id'] ?? 0);
check('in storico c\'è solo B, con le sue 4 serie', array_column(rows("SELECT id FROM gym_workout_history WHERE user_id = ?", [$t['id']]), 'id') == [$idB]
    && (int) scalar("SELECT COUNT(*) FROM gym_workout_sets WHERE workout_history_id = ?", [$idB]) === 4);
check('nessuna serie, premio o registro di A rimasto (cascate)',
    (int) scalar("SELECT COUNT(*) FROM gym_workout_sets WHERE workout_history_id = ?", [$idA]) === 0
    && (int) scalar("SELECT COUNT(*) FROM gym_workout_rewards WHERE workout_id = ?", [$idA]) === 0
    && (int) scalar("SELECT COUNT(*) FROM gym_workout_exercise_rewards WHERE workout_id = ?", [$idA]) === 0);

finishTest();
