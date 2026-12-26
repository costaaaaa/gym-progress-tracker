<?php
// Eseguito da tests/add_exercise_locks.sh (serve un database con lo schema del repo).
// Argomenti: cartella backend da provare, fase.
//
// Aggiungere (workout/add_exercise.php) e modificare (workout/update_exercise.php) esercizi in scheda con richieste
// contemporanee: nessuno stallo 1213 (Deadlock found) nel log del server, tutte le richieste finiscono con 201 o 200,
// le posizioni del giorno restano 1..n senza doppi e ogni esercizio ha il numero di serie giusto. Il tetto di 30 esercizi
// per giorno è esatto (con 29 esercizi e sei aggiunte insieme: una 201 e cinque 409), e un giorno, una scheda o un account
// eliminati mentre l'aggiunta aspetta la riga della scheda danno 404; nel caso del trentesimo esercizio inserito da un'altra
// connessione l'aggiunta aspetta la riga del giorno e risponde 409. Avvia il server integrato di PHP sul backend (8 processi)
// e chiama gli endpoint veri; cinque casi usano una connessione di prova che tiene aperto un blocco.

$backend = $argv[1];
require $backend . '/config/database.php';
require $backend . '/config/api_helpers.php';
require __DIR__ . '/lib/http_test.php';
require __DIR__ . '/lib/server_test.php';
require __DIR__ . '/lib/lock_test.php';

const PORT_A = 8096;
const LOG_A = '/tmp/ae-a.log';
const ROUNDS = 10;      // giri per caso
const PARALLEL = 6;     // richieste per giro: 60 per caso
const MAX_PER_DAY = 30;

putenv('RL_WORKOUT_SAVE_USER_MAX=1000');
putenv('MAIL_DRIVER=log');

startServer($backend, PORT_A, LOG_A, ['PHP_CLI_SERVER_WORKERS' => '8']);

$conn = (new Database())->getConnection();
$catalogExercise = (int) dbScalar($conn, "SELECT MIN(id) FROM gym_exercises");

function sql($query, $params = [])
{
    global $conn;
    dbSql($conn, $query, $params);
}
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
// Account Pro di prova (nessun tetto di giorni che disturbi). Ritorna ['id' =>, 'bearer' =>]
function newUser()
{
    global $conn;
    static $n = 0;
    $n++;
    sql("INSERT INTO gym_users (username, email, password, tier) VALUES (?, ?, 'x', 'pro')", ["ae$n", "ae$n@example.test"]);
    $id = (int) $conn->lastInsertId();
    $token = bin2hex(random_bytes(16));
    sql("INSERT INTO gym_api_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 DAY))", [$id, hash('sha256', $token)]);
    return ['id' => $id, 'bearer' => $token];
}
// Scheda attiva dell'utente con $n giorni. Ritorna ['plan' =>, 'days' => [id, ...]]
function newPlan($user, $n)
{
    global $conn;
    sql("INSERT INTO gym_workout_plans (user_id, name, is_active) VALUES (?, 'Scheda', 1)", [$user['id']]);
    $plan = (int) $conn->lastInsertId();
    $days = [];
    for ($i = 1; $i <= $n; $i++) {
        sql("INSERT INTO gym_workout_days (plan_id, name, day_order) VALUES (?, ?, ?)", [$plan, "G$i", $i]);
        $days[] = (int) $conn->lastInsertId();
    }
    return ['plan' => $plan, 'days' => $days];
}
// Un esercizio già in scheda, in posizione $position, con $sets serie. Ritorna l'id
function seedExercise($dayId, $sets, $position)
{
    global $conn, $catalogExercise;
    sql("INSERT INTO gym_workout_exercises (day_id, exercise_id, position, rest) VALUES (?, ?, ?, 60)", [$dayId, $catalogExercise, $position]);
    $id = (int) $conn->lastInsertId();
    for ($s = 1; $s <= $sets; $s++) {
        sql("INSERT INTO gym_workout_plan_sets (workout_exercise_id, set_number, kind, reps_min, reps_max) VALUES (?, ?, 'working', 8, 8)", [$id, $s]);
    }
    return $id;
}
function setsBody($n)
{
    $sets = [];
    for ($i = 1; $i <= $n; $i++) {
        $sets[] = ['set_number' => $i, 'kind' => 'working', 'reps_min' => 10, 'reps_max' => 10];
    }
    return $sets;
}
function addBody($dayId, $sets = 3)
{
    global $catalogExercise;
    return ['day_id' => $dayId, 'exercise_id' => $catalogExercise, 'rest' => 60, 'planned_sets' => setsBody($sets)];
}
function updateBody($dayId, $workoutExerciseId, $sets)
{
    return ['day_id' => $dayId, 'exercise_id' => $workoutExerciseId, 'rest' => 90, 'planned_sets' => setsBody($sets)];
}
// Quante volte il log del server riporta uno stallo (1213, Deadlock found)
function deadlocks()
{
    return substr_count((string) @file_get_contents(LOG_A), 'Deadlock found');
}
function exerciseCount($dayId)
{
    return (int) scalar("SELECT COUNT(*) FROM gym_workout_exercises WHERE day_id = ?", [$dayId]);
}
function setCount($workoutExerciseId)
{
    return (int) scalar("SELECT COUNT(*) FROM gym_workout_plan_sets WHERE workout_exercise_id = ?", [$workoutExerciseId]);
}
// Vuoto se le posizioni del giorno sono 1..n senza doppi né buchi, altrimenti la descrizione del difetto
function positionsProblem($dayId)
{
    $positions = array_map('intval', array_column(rows("SELECT position FROM gym_workout_exercises WHERE day_id = ? ORDER BY position, id", [$dayId]), 'position'));
    return $positions === range(1, count($positions)) || $positions === [] ? '' : 'posizioni ' . json_encode($positions);
}
// Vuoto se ogni esercizio del giorno ha $sets serie, altrimenti la descrizione del difetto
function setsProblem($dayId, $sets)
{
    foreach (rows("SELECT id FROM gym_workout_exercises WHERE day_id = ?", [$dayId]) as $row) {
        if (setCount($row['id']) !== $sets) {
            return 'esercizio ' . $row['id'] . ' con ' . setCount($row['id']) . ' serie invece di ' . $sets;
        }
    }
    return '';
}

// Un caso: ROUNDS giri di PARALLEL richieste partite insieme sullo stesso endpoint. $make($round) prepara i dati e ritorna
// [corpi, utenti (uno solo o uno per corpo), funzione che ritorna il difetto dei dati o ''].
// Controlli: tutte le richieste con il codice atteso, nessuno stallo nel log, dati giusti.
function runCase($label, $endpoint, $expectedCode, callable $make)
{
    $codes = [];
    $problems = [];
    $before = deadlocks();
    for ($round = 0; $round < ROUNDS; $round++) {
        [$bodies, $auth, $verify] = $make($round);
        foreach (parallelPost(PORT_A, "/api/workout/$endpoint", $bodies, $auth) as [$code]) {
            $codes[$code] = ($codes[$code] ?? 0) + 1;
        }
        if ($problem = $verify()) {
            $problems[] = $problem;
        }
    }
    ksort($codes);
    $total = ROUNDS * PARALLEL;
    check("$label: $total richieste, tutte $expectedCode", $codes === [$expectedCode => $total], json_encode($codes));
    check("$label: nessuno stallo 1213 nel log", deadlocks() === $before, (deadlocks() - $before) . ' stalli');
    check("$label: dati giusti", $problems === [], implode('; ', array_slice($problems, 0, 3)));
}

echo "Aggiunta di esercizi con richieste contemporanee\n";
// Per ogni giorno coinvolto: posizioni 1..n senza doppi e 3 serie per esercizio (anche quelli già presenti)
$addVerifier = function (array $dayIds, $expectedPerDay) {
    return function () use ($dayIds, $expectedPerDay) {
        foreach ($dayIds as $dayId) {
            if (exerciseCount($dayId) !== $expectedPerDay) {
                return "giorno $dayId con " . exerciseCount($dayId) . " esercizi invece di $expectedPerDay";
            }
            if ($problem = positionsProblem($dayId) ?: setsProblem($dayId, 3)) {
                return $problem;
            }
        }
        return '';
    };
};
runCase('un utente, giorni diversi vuoti', 'add_exercise.php', 201, function () use ($addVerifier) {
    $u = newUser();
    $days = newPlan($u, PARALLEL)['days'];
    return [array_map('addBody', $days), $u, $addVerifier($days, 1)];
});
runCase('un utente, giorni diversi con esercizi', 'add_exercise.php', 201, function () use ($addVerifier) {
    $u = newUser();
    $days = newPlan($u, PARALLEL)['days'];
    foreach ($days as $day) {
        foreach ([1, 2, 3] as $position) {
            seedExercise($day, 3, $position);
        }
    }
    return [array_map('addBody', $days), $u, $addVerifier($days, 4)];
});
runCase('un utente, stesso giorno vuoto', 'add_exercise.php', 201, function () use ($addVerifier) {
    $u = newUser();
    $day = newPlan($u, 1)['days'][0];
    return [array_fill(0, PARALLEL, addBody($day)), $u, $addVerifier([$day], PARALLEL)];
});
runCase('un utente, stesso giorno con esercizi', 'add_exercise.php', 201, function () use ($addVerifier) {
    $u = newUser();
    $day = newPlan($u, 1)['days'][0];
    foreach ([1, 2, 3] as $position) {
        seedExercise($day, 3, $position);
    }
    return [array_fill(0, PARALLEL, addBody($day)), $u, $addVerifier([$day], 3 + PARALLEL)];
});
foreach (['giorni vuoti' => 0, 'giorni con esercizi' => 3] as $what => $present) {
    runCase("utenti diversi, $what", 'add_exercise.php', 201, function () use ($addVerifier, $present) {
        $users = [];
        $bodies = [];
        $days = [];
        for ($i = 0; $i < PARALLEL; $i++) {
            $users[] = $u = newUser();
            $day = newPlan($u, 1)['days'][0];
            for ($position = 1; $position <= $present; $position++) {
                seedExercise($day, 3, $position);
            }
            $days[] = $day;
            $bodies[] = addBody($day);
        }
        return [$bodies, $users, $addVerifier($days, $present + 1)];
    });
}

echo "Modifica di esercizi con richieste contemporanee\n";
// Ogni esercizio del giorno finisce con $to serie
foreach ([[3, 3], [3, 5], [5, 2], [0, 3]] as [$from, $to]) {
    runCase("un utente, esercizi vicini, $from -> $to serie", 'update_exercise.php', 200, function () use ($from, $to) {
        $u = newUser();
        $day = newPlan($u, 1)['days'][0];
        $bodies = [];
        for ($i = 1; $i <= PARALLEL; $i++) {
            $bodies[] = updateBody($day, seedExercise($day, $from, $i), $to);
        }
        return [$bodies, $u, fn() => setsProblem($day, $to)];
    });
}
runCase('un utente, stesso esercizio, 3 -> 5 serie', 'update_exercise.php', 200, function () {
    $u = newUser();
    $day = newPlan($u, 1)['days'][0];
    $exercise = seedExercise($day, 3, 1);
    return [array_fill(0, PARALLEL, updateBody($day, $exercise, 5)), $u, fn() => setsProblem($day, 5)];
});
runCase('utenti diversi, esercizi vicini, 3 -> 5 serie', 'update_exercise.php', 200, function () {
    $users = [];
    $bodies = [];
    $days = [];
    for ($i = 0; $i < PARALLEL; $i++) {
        $users[] = $u = newUser();
        $day = newPlan($u, 1)['days'][0];
        $days[] = $day;
        $bodies[] = updateBody($day, seedExercise($day, 3, 1), 5);
    }
    return [$bodies, $users, function () use ($days) {
        foreach ($days as $day) {
            if ($problem = setsProblem($day, 5)) {
                return $problem;
            }
        }
        return '';
    }];
});

echo "Aggiunte e modifiche insieme, tre giorni\n";
$codes = [];
$problems = [];
$before = deadlocks();
for ($round = 0; $round < ROUNDS; $round++) {
    $u = newUser();
    $days = newPlan($u, 3)['days'];
    $pending = [];
    $startAt = microtime(true) + 1.0;
    $existing = [];
    foreach ($days as $day) {
        $existing[$day] = seedExercise($day, 3, 1);
        $pending[] = startPost(PORT_A, '/api/workout/add_exercise.php', addBody($day), $u, $startAt);
        $pending[] = startPost(PORT_A, '/api/workout/update_exercise.php', updateBody($day, $existing[$day], 5), $u, $startAt);
    }
    foreach ($pending as $handle) {
        $code = waitPost($handle)[0];
        $codes[$code] = ($codes[$code] ?? 0) + 1;
    }
    foreach ($days as $day) {
        if (exerciseCount($day) !== 2 || positionsProblem($day) || setCount($existing[$day]) !== 5) {
            $problems[] = "giorno $day: " . exerciseCount($day) . ' esercizi, ' . (positionsProblem($day) ?: 'posizioni giuste') . ', ' . setCount($existing[$day]) . ' serie dell\'esercizio modificato';
        }
    }
}
ksort($codes);
$expectedCodes = [200 => ROUNDS * 3, 201 => ROUNDS * 3];
check('60 richieste (30 aggiunte, 30 modifiche): 201 e 200', $codes === $expectedCodes, json_encode($codes));
check('nessuno stallo 1213 nel log', deadlocks() === $before, (deadlocks() - $before) . ' stalli');
check('dati giusti', $problems === [], implode('; ', array_slice($problems, 0, 3)));

echo "Tetto di 30 esercizi per giorno\n";
// Con 29 esercizi e sei aggiunte insieme ne passa una sola: la 201; le altre cinque sono 409 too_many_plan_exercises
$accepted = 0;
$refused = 0;
$wrongBody = 0;
$problems = [];
$before = deadlocks();
for ($round = 0; $round < 5; $round++) {
    $u = newUser();
    $day = newPlan($u, 1)['days'][0];
    for ($position = 1; $position < MAX_PER_DAY; $position++) {
        seedExercise($day, 1, $position);
    }
    foreach (parallelPost(PORT_A, '/api/workout/add_exercise.php', array_fill(0, PARALLEL, addBody($day, 1)), $u) as [$code, $res]) {
        $accepted += $code === 201 ? 1 : 0;
        $refused += $code === 409 ? 1 : 0;
        $wrongBody += $code === 409 && ($res['code'] ?? '') !== 'too_many_plan_exercises' ? 1 : 0;
    }
    if (exerciseCount($day) !== MAX_PER_DAY || positionsProblem($day)) {
        $problems[] = 'giorno ' . $day . ' con ' . exerciseCount($day) . ' esercizi, ' . (positionsProblem($day) ?: 'posizioni giuste');
    }
}
check('29 esercizi e sei aggiunte insieme, cinque giri: 5 accettate (201) e 25 rifiutate (409)', $accepted === 5 && $refused === 25, "201: $accepted, 409: $refused");
check('i rifiuti hanno il codice too_many_plan_exercises', $wrongBody === 0, "$wrongBody con un altro codice");
check('ogni giorno finisce con 30 esercizi, posizioni 1..30', $problems === [], implode('; ', array_slice($problems, 0, 3)));
check('nessuno stallo 1213 nel log', deadlocks() === $before, (deadlocks() - $before) . ' stalli');

echo "Il blocco del giorno\n";
// Una connessione di prova inserisce il trentesimo esercizio tenendo solo la riga del giorno, senza quella della scheda (un'aggiunta
// vera prende prima la scheda): serve a provare il blocco del giorno. La richiesta vera aspetta quel blocco e, a conferma
// avvenuta, conta anche quell'esercizio
$holder = (new Database())->getConnection();
$u = newUser();
$day = newPlan($u, 1)['days'][0];
for ($position = 1; $position < MAX_PER_DAY; $position++) {
    seedExercise($day, 1, $position);
}
$holder->beginTransaction();
$holder->prepare("SELECT id FROM gym_workout_days WHERE id = ? FOR UPDATE")->execute([$day]);
$holder->prepare("INSERT INTO gym_workout_exercises (day_id, exercise_id, position, rest) VALUES (?, ?, ?, 60)")->execute([$day, $catalogExercise, MAX_PER_DAY]);
$pending = startPost(PORT_A, '/api/workout/add_exercise.php', addBody($day, 1), $u);
sleep(2);
check('con il giorno bloccato dall\'altra connessione la richiesta aspetta', proc_get_status($pending[0])['running'], 'la richiesta è già finita');
check('...e dall\'altra connessione il giorno ha ancora 29 esercizi', exerciseCount($day) === MAX_PER_DAY - 1, 'esercizi ' . exerciseCount($day));
$holder->commit();
[$code, $res] = waitPost($pending);
check('confermato il trentesimo, la richiesta vede il giorno pieno: 409 too_many_plan_exercises e 30 esercizi', $code === 409 && ($res['code'] ?? '') === 'too_many_plan_exercises' && exerciseCount($day) === MAX_PER_DAY, "codice $code: " . json_encode($res) . ', esercizi ' . exerciseCount($day));

// Una connessione di prova elimina il giorno come WorkoutDay::delete() (blocca la scheda e i giorni, poi cancella serie,
// esercizi e giorno) e non conferma: l'aggiunta ha già letto il giorno e aspetta la riga della scheda, tenuta dalla connessione;
// a conferma avvenuta la scheda c'è ancora ma il giorno no, e risponde 404 senza scrivere niente
$u = newUser();
['plan' => $plan, 'days' => $days] = newPlan($u, 2);
seedExercise($days[0], 2, 1);
$holder->beginTransaction();
$holder->prepare("SELECT id FROM gym_workout_plans WHERE id = ? FOR UPDATE")->execute([$plan]);
$holder->prepare("SELECT id FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order, id FOR UPDATE")->execute([$plan]);
$holder->prepare("DELETE ps FROM gym_workout_plan_sets ps JOIN gym_workout_exercises e ON e.id = ps.workout_exercise_id WHERE e.day_id = ?")->execute([$days[0]]);
$holder->prepare("DELETE FROM gym_workout_exercises WHERE day_id = ?")->execute([$days[0]]);
$holder->prepare("DELETE FROM gym_workout_days WHERE id = ?")->execute([$days[0]]);
$pending = startPost(PORT_A, '/api/workout/add_exercise.php', addBody($days[0]), $u);
sleep(2);
check('con il giorno in eliminazione la richiesta aspetta', proc_get_status($pending[0])['running'], 'la richiesta è già finita');
$holder->commit();
[$code, $res] = waitPost($pending);
check('eliminato il giorno, la richiesta risponde 404 (non 503)', $code === 404 && ($res['success'] ?? null) === false, "codice $code: " . json_encode($res));
check('...e non scrive esercizi né serie', exerciseCount($days[0]) === 0 && (int) scalar("SELECT COUNT(*) FROM gym_workout_plan_sets ps LEFT JOIN gym_workout_exercises e ON e.id = ps.workout_exercise_id WHERE e.id IS NULL") === 0, 'esercizi ' . exerciseCount($days[0]));

echo "Nessun gap lock\n";
// Una connessione di prova in REPEATABLE READ fa quello che faceva l'aggiunta di prima, in due passi con una pausa in mezzo:
// legge il massimo della posizione con un blocco condiviso (l'INSERT ... SELECT lo prende da sé, con un gap lock sull'indice di
// day_id) e poi inserisce. La richiesta vera aggiunge a un altro giorno vuoto: non deve prendere nessun gap lock, altrimenti le due
// si aspettano a vicenda (1213, Deadlock found)
$u = newUser();
$days = newPlan($u, 2)['days'];
$holder->beginTransaction();
$holder->prepare("SELECT COALESCE(MAX(position), 0) FROM gym_workout_exercises WHERE day_id = ? FOR SHARE")->execute([$days[0]]);
$pending = startPost(PORT_A, '/api/workout/add_exercise.php', addBody($days[1]), $u);
sleep(2);
$errorCode = holderCommit($holder, function () use ($holder, $days, $catalogExercise) {
    $holder->prepare("INSERT INTO gym_workout_exercises (day_id, exercise_id, position, rest) VALUES (?, ?, 1, 60)")->execute([$days[0], $catalogExercise]);
});
check('l\'inserimento dell\'altra connessione riesce, senza errore 1213 (Deadlock found)', $errorCode === null, 'errore ' . json_encode($errorCode));
[$code, $res] = waitPost($pending);
check('la richiesta finisce con 201 e un esercizio in ognuno dei due giorni', $code === 201 && exerciseCount($days[0]) === 1 && exerciseCount($days[1]) === 1, "codice $code: " . json_encode($res));

echo "Eliminazione della scheda o dell'account in corso\n";
// La connessione di prova fa quello che fa WorkoutPlan::delete() (blocca l'utente e le schede, poi cancella gli esercizi) o
// User::deleteRecords() (lo stesso per tutte le schede dell'utente) e si ferma prima dei giorni; intanto parte la vera add_exercise.php.
// L'aggiunta deve aspettare (blocca prima la scheda, come l'eliminazione), l'eliminazione deve confermarsi senza 1213 (Deadlock found)
// e l'aggiunta rispondere 404 senza scrivere niente
function holdDeletionUntilDays($h, $userId, $planId = null)
{
    $where = "WHERE p.user_id = ?" . ($planId === null ? "" : " AND p.id = ?");
    $params = $planId === null ? [$userId] : [$userId, $planId];
    holdUserLock($h, $userId);
    holdPlansLock($h, $userId, $planId);
    $h->prepare("DELETE e FROM gym_workout_exercises e JOIN gym_workout_days d ON d.id = e.day_id JOIN gym_workout_plans p ON p.id = d.plan_id $where")->execute($params);
    return [$where, $params];
}
foreach (['della scheda' => false, "dell'account" => true] as $what => $account) {
    $u = newUser();
    ['plan' => $plan, 'days' => $days] = newPlan($u, 2);
    seedExercise($days[0], 2, 1);
    seedExercise($days[0], 2, 2);
    $holder->beginTransaction();
    [$where, $params] = holdDeletionUntilDays($holder, $u['id'], $account ? null : $plan);
    $pending = startPost(PORT_A, '/api/workout/add_exercise.php', addBody($days[0]), $u);
    sleep(2);
    check("eliminazione $what a metà: la richiesta di aggiunta aspetta", proc_get_status($pending[0])['running'], 'la richiesta è già finita');
    $errorCode = holderCommit($holder, function () use ($holder, $where, $params, $u, $plan, $account) {
        $holder->prepare("DELETE d FROM gym_workout_days d JOIN gym_workout_plans p ON p.id = d.plan_id $where")->execute($params);
        $holder->prepare($account ? "DELETE FROM gym_users WHERE id = ?" : "DELETE FROM gym_workout_plans WHERE id = ?")->execute([$account ? $u['id'] : $plan]);
    });
    check("eliminazione $what a metà: si conferma senza errore 1213 (Deadlock found)", $errorCode === null, 'errore ' . json_encode($errorCode));
    [$code, $res] = waitPost($pending);
    check("eliminazione $what: l'aggiunta risponde 404 e non scrive niente", $code === 404 && ($res['success'] ?? null) === false
        && exerciseCount($days[0]) === 0 && (int) scalar("SELECT COUNT(*) FROM gym_workout_plan_sets ps LEFT JOIN gym_workout_exercises e ON e.id = ps.workout_exercise_id WHERE e.id IS NULL") === 0,
        "codice $code: " . json_encode($res) . ', esercizi ' . exerciseCount($days[0]));
}

finishTest();
