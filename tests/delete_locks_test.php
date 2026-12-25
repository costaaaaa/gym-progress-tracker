<?php
// Eseguito da tests/delete_locks.sh (serve un database con lo schema del repo).
// Argomenti: cartella backend da provare, fase.
//
// Eliminare un account (User::deleteRecords) o una scheda (WorkoutPlan::delete) prende i blocchi nell'ordine degli
// altri scrittori: prima la riga dell'utente, poi le schede, poi i giorni. Così le richieste contemporanee si mettono
// in fila invece di finire in stallo (1213, risposta 500 o 503). Avvia il server integrato di PHP sul backend (4
// processi) e chiama gli endpoint veri; per ogni caso una connessione di prova fa la prima operazione con le stesse
// istruzioni, nello stesso ordine, del codice corretto, e la lascia a metà mentre l'endpoint vero fa la seconda.
$backend = $argv[1];
require $backend . '/config/database.php';
require $backend . '/config/api_helpers.php';
require __DIR__ . '/lib/http_test.php';
require __DIR__ . '/lib/server_test.php';
require __DIR__ . '/lib/lock_test.php';

const PORT_A = 8096;
const LOG_A = '/tmp/dl-a.log';
const PW = 'Prova!DeleteLocks2026';

putenv('MAIL_DRIVER=log');

startServer($backend, PORT_A, LOG_A, ['PHP_CLI_SERVER_WORKERS' => '4']);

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
function api($method, $path, $auth = null, $body = null, $extra = [])
{
    return httpApi(PORT_A, $method, $path, $auth, $body, $extra);
}
// Account di prova. Ritorna ['id' =>, 'bearer' =>]
function newUser($name, $tier = 'plus')
{
    global $conn;
    sql("INSERT INTO gym_users (username, email, password, tier) VALUES (?, ?, ?, ?)",
        [$name, "$name@example.test", password_hash(PW, PASSWORD_DEFAULT), $tier]);
    $id = (int) $conn->lastInsertId();
    $token = bin2hex(random_bytes(16));
    sql("INSERT INTO gym_api_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 DAY))", [$id, hash('sha256', $token)]);
    return ['id' => $id, 'bearer' => $token];
}
// Scheda con i giorni di $names (day_order 1..n), ognuno con un esercizio. Ritorna l'id della scheda
function newPlan($userId, array $names, $active = 1)
{
    global $conn;
    $exercise = (int) scalar("SELECT id FROM gym_exercises ORDER BY id LIMIT 1");
    sql("INSERT INTO gym_workout_plans (user_id, name, is_active) VALUES (?, 'Scheda', ?)", [$userId, $active]);
    $plan = (int) $conn->lastInsertId();
    foreach ($names as $i => $name) {
        sql("INSERT INTO gym_workout_days (plan_id, name, day_order) VALUES (?, ?, ?)", [$plan, $name, $i + 1]);
        sql("INSERT INTO gym_workout_exercises (day_id, exercise_id, position, rest) VALUES (?, ?, 1, 60)", [(int) $conn->lastInsertId(), $exercise]);
    }
    return $plan;
}
function dayIds($planId)
{
    return array_map('intval', array_column(rows("SELECT id FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order, id", [$planId]), 'id'));
}
// Un utente con due schede: la prima (attiva) di tre giorni, la seconda di uno. Ritorna [utente, scheda 1, scheda 2]
function newUserWithPlans($name)
{
    $u = newUser($name);
    $plan = newPlan($u['id'], ['A', 'B', 'C']);
    $other = newPlan($u['id'], ['Z'], 0);
    return [$u, $plan, $other];
}
function userExists($u)
{
    return (int) scalar("SELECT COUNT(*) FROM gym_users WHERE id = ?", [$u['id']]) === 1;
}
function planCount($u)
{
    return (int) scalar("SELECT COUNT(*) FROM gym_workout_plans WHERE user_id = ?", [$u['id']]);
}
// Giorni ed esercizi di una scheda che non esistono più
function leftovers($planId)
{
    return (int) scalar("SELECT COUNT(*) FROM gym_workout_days WHERE plan_id = ?", [$planId])
        + (int) scalar("SELECT COUNT(*) FROM gym_workout_exercises e JOIN gym_workout_days d ON d.id = e.day_id WHERE d.plan_id = ?", [$planId]);
}
function stillWaiting($handle)
{
    return proc_get_status($handle[0])['running'];
}

// Le istruzioni del codice corretto, una per riga di questo elenco (i blocchi dell'utente e delle schede sono in
// tests/lib/lock_test.php). $h è la connessione di prova, già in transazione.
// User::deleteRecords: utente, poi schede (WorkoutPlan::deleteDaysAndExercises), poi il resto, poi l'utente
function deleteExercisesOf($h, $userId, $planId = null)
{
    $h->prepare("DELETE e FROM gym_workout_exercises e JOIN gym_workout_days d ON d.id = e.day_id JOIN gym_workout_plans p ON p.id = d.plan_id WHERE p.user_id = ?" . ($planId === null ? "" : " AND p.id = ?"))
        ->execute($planId === null ? [$userId] : [$userId, $planId]);
}
function deleteDaysOf($h, $userId, $planId = null)
{
    $h->prepare("DELETE d FROM gym_workout_days d JOIN gym_workout_plans p ON p.id = d.plan_id WHERE p.user_id = ?" . ($planId === null ? "" : " AND p.id = ?"))
        ->execute($planId === null ? [$userId] : [$userId, $planId]);
}
// Come WorkoutPlan::delete, a metà: utente, scheda, esercizi. Il resto in finishPlanDelete
function startPlanDelete($h, $userId, $planId)
{
    holdUserLock($h, $userId);
    holdPlansLock($h, $userId, $planId);
    deleteExercisesOf($h, $userId, $planId);
}
function finishPlanDelete($h, $userId, $planId)
{
    deleteDaysOf($h, $userId, $planId);
    $h->prepare("DELETE FROM gym_workout_plans WHERE id = ? AND user_id = ?")->execute([$planId, $userId]);
}
// Come User::deleteRecords, a metà: utente, tutte le schede, esercizi, giorni, poi esercizi personali e codici. Il resto in finishAccountDelete
function startAccountDelete($h, $userId)
{
    holdUserLock($h, $userId);
    holdPlansLock($h, $userId);
    deleteExercisesOf($h, $userId);
    deleteDaysOf($h, $userId);
    $h->prepare("DELETE FROM gym_exercises WHERE created_by = ? AND status <> 'approved'")->execute([$userId]);
    $h->prepare("DELETE FROM gym_signup_code_uses WHERE user_id = ? AND status <> 'applied'")->execute([$userId]);
}
function finishAccountDelete($h, $userId)
{
    $h->prepare("DELETE FROM gym_users WHERE id = ?")->execute([$userId]);
}
// Come WorkoutDay::delete, a metà: solo la scheda (la lettura del giorno non blocca). Il resto in finishDayDelete
function startDayDelete($h, $planId)
{
    $h->prepare("SELECT id FROM gym_workout_plans WHERE id = ? FOR UPDATE")->execute([$planId]);
}
function finishDayDelete($h, $planId, $dayId)
{
    $locked = $h->prepare("SELECT id FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order, id FOR UPDATE");
    $locked->execute([$planId]);
    $dayIds = array_map('intval', $locked->fetchAll(PDO::FETCH_COLUMN));
    $h->prepare("DELETE ps FROM gym_workout_plan_sets ps JOIN gym_workout_exercises e ON e.id = ps.workout_exercise_id WHERE e.day_id = ?")->execute([$dayId]);
    $h->prepare("DELETE FROM gym_workout_exercises WHERE day_id = ?")->execute([$dayId]);
    $h->prepare("DELETE FROM gym_workout_days WHERE id = ?")->execute([$dayId]);
    $update = $h->prepare("UPDATE gym_workout_days SET day_order = ? WHERE id = ?");
    $order = 0;
    foreach ($dayIds as $id) {
        if ($id !== $dayId) {
            $update->execute([++$order, $id]);
        }
    }
}
// Come WorkoutPlan::activateExclusively, dopo il blocco dell'utente (che ha già preso chi chiama): la scheda, poi le
// UPDATE di is_active
function activatePlan($h, $userId, $planId)
{
    $h->prepare("SELECT id FROM gym_workout_plans WHERE id = ? AND user_id = ? FOR UPDATE")->execute([$planId, $userId]);
    $h->prepare("UPDATE gym_workout_plans SET is_active = 0 WHERE user_id = ?")->execute([$userId]);
    $h->prepare("UPDATE gym_workout_plans SET is_active = 1 WHERE id = ? AND user_id = ?")->execute([$planId, $userId]);
}

$holder = (new Database())->getConnection();

// Un caso: $start porta la connessione di prova a metà, poi parte la richiesta vera, che deve aspettare; poi $finish e la
// conferma. Ritorna [errore dell'altra connessione, codice, risposta, in attesa]
function contend($holder, $start, $path, array $body, array $user, callable $finish)
{
    $holder->beginTransaction();
    $start($holder);
    $pending = startPost(PORT_A, $path, $body, $user);
    sleep(2);
    $waiting = stillWaiting($pending);
    $errorCode = holderCommit($holder, $finish);
    [$code, $res] = waitPost($pending);
    return [$errorCode, $code, $res, $waiting];
}
function noDeadlock($errorCode, $label)
{
    check("$label: l'altra connessione si conferma senza errore 1213", $errorCode === null, 'errore ' . json_encode($errorCode));
}

echo "Eliminare due volte la stessa scheda, una dopo l'altra\n";
// La connessione di prova fa quello che fa WorkoutPlan::delete e non conferma; delete_plan.php vero sulla stessa scheda
// aspetta. A conferma avvenuta la scheda non c'è più, come quando sparisce fra il controllo e il DELETE: 200 e niente di rotto
[$u, $plan, $other] = newUserWithPlans('dlTwice');
[$errorCode, $code, $res, $waiting] = contend($holder, fn($h) => startPlanDelete($h, $u['id'], $plan), '/api/workout/delete_plan.php', ['plan_id' => $plan], $u,
    fn() => finishPlanDelete($holder, $u['id'], $plan));
check('la seconda eliminazione aspetta (non è finita dopo due secondi)', $waiting, '');
noDeadlock($errorCode, 'prima eliminazione della scheda');
check('la seconda risponde 200 e la scheda non c\'è più, senza giorni né esercizi', $code === 200 && leftovers($plan) === 0
    && (int) scalar("SELECT COUNT(*) FROM gym_workout_plans WHERE id = ?", [$plan]) === 0, "codice $code: " . json_encode($res));
check('l\'altra scheda e l\'utente restano', planCount($u) === 1 && userExists($u) && leftovers($other) === 2, 'schede ' . planCount($u));

echo "Eliminare un giorno e l'account insieme\n";
[$u, $plan, $other] = newUserWithPlans('dlDayAcc');
$days = dayIds($plan);
[$errorCode, $code, $res, $waiting] = contend($holder, fn($h) => startDayDelete($h, $plan), '/api/user/delete.php', ['password' => PW], $u,
    fn() => finishDayDelete($holder, $plan, $days[1]));
check('l\'eliminazione dell\'account aspetta', $waiting, '');
noDeadlock($errorCode, 'eliminazione del giorno');
check('l\'account si elimina: 200, né utente né schede né giorni', $code === 200 && !userExists($u) && planCount($u) === 0 && leftovers($plan) === 0 && leftovers($other) === 0,
    "codice $code: " . json_encode($res));

echo "Eliminare l'account mentre si attiva una scheda\n";
// L'attivazione fa lockUser() e trova l'utente sparito: 503 come prima, senza stallo
[$u, $plan, $other] = newUserWithPlans('dlAccAct');
[$errorCode, $code, $res, $waiting] = contend($holder, fn($h) => startAccountDelete($h, $u['id']), '/api/workout/activate_plan.php', ['plan_id' => $other], $u,
    fn() => finishAccountDelete($holder, $u['id']));
check('l\'attivazione aspetta', $waiting, '');
noDeadlock($errorCode, 'eliminazione dell\'account');
check('l\'attivazione trova l\'utente eliminato: 503, nessuna scheda', $code === 503 && !userExists($u) && planCount($u) === 0, "codice $code: " . json_encode($res));

echo "Eliminare l'account mentre si aggiungono giorni\n";
[$u, $plan, $other] = newUserWithPlans('dlAccAdd');
[$errorCode, $code, $res, $waiting] = contend($holder, fn($h) => startAccountDelete($h, $u['id']), '/api/workout/create_days.php', ['plan_id' => $plan, 'days' => [['name' => 'Nuovo']]], $u,
    fn() => finishAccountDelete($holder, $u['id']));
check('l\'aggiunta aspetta', $waiting, '');
noDeadlock($errorCode, 'eliminazione dell\'account');
check('l\'aggiunta trova la scheda eliminata: 404, nessun giorno', $code === 404 && !userExists($u) && leftovers($plan) === 0, "codice $code: " . json_encode($res));

echo "Eliminare l'account mentre si elimina una scheda\n";
[$u, $plan, $other] = newUserWithPlans('dlAccPlan');
[$errorCode, $code, $res, $waiting] = contend($holder, fn($h) => startAccountDelete($h, $u['id']), '/api/workout/delete_plan.php', ['plan_id' => $plan], $u,
    fn() => finishAccountDelete($holder, $u['id']));
check('l\'eliminazione della scheda aspetta', $waiting, '');
noDeadlock($errorCode, 'eliminazione dell\'account');
check('la scheda è già sparita con l\'account: 200, nessuna scheda né giorno', $code === 200 && !userExists($u) && planCount($u) === 0 && leftovers($plan) === 0 && leftovers($other) === 0,
    "codice $code: " . json_encode($res));

echo "Eliminare l'account mentre si elimina un giorno\n";
[$u, $plan, $other] = newUserWithPlans('dlAccDay');
$days = dayIds($plan);
[$errorCode, $code, $res, $waiting] = contend($holder, fn($h) => startAccountDelete($h, $u['id']), '/api/workout/delete_day.php', ['day_id' => $days[1]], $u,
    fn() => finishAccountDelete($holder, $u['id']));
check('l\'eliminazione del giorno aspetta', $waiting, '');
noDeadlock($errorCode, 'eliminazione dell\'account');
check('il giorno è sparito con l\'account: 404', $code === 404 && !userExists($u) && leftovers($plan) === 0, "codice $code: " . json_encode($res));

echo "Attivare una scheda mentre si elimina l'account\n";
// La connessione di prova ha solo la riga dell'utente (come l'inizio di deleteRecords o di activateExclusively): user/delete.php
// vero aspetta quel blocco prima di toccare le schede. Poi la connessione prende la scheda e fa le UPDATE dell'attivazione:
// se l'eliminazione avesse già bloccato le schede, ognuna aspetterebbe l'altra (1213)
[$u, $plan, $other] = newUserWithPlans('dlActAcc');
[$errorCode, $code, $res, $waiting] = contend($holder, fn($h) => holdUserLock($h, $u['id']), '/api/user/delete.php', ['password' => PW], $u,
    fn() => activatePlan($holder, $u['id'], $other));
check('l\'eliminazione dell\'account aspetta il blocco dell\'utente', $waiting, '');
noDeadlock($errorCode, 'attivazione della scheda');
check('l\'account si elimina: 200, né utente né schede né giorni', $code === 200 && !userExists($u) && planCount($u) === 0 && leftovers($plan) === 0 && leftovers($other) === 0,
    "codice $code: " . json_encode($res));

echo "Attivare una scheda mentre se ne elimina una\n";
// Come sopra, con delete_plan.php: lockUser() aspetta prima di bloccare la scheda, che intanto prende la connessione di prova
[$u, $plan, $other] = newUserWithPlans('dlActPlan');
[$errorCode, $code, $res, $waiting] = contend($holder, fn($h) => holdUserLock($h, $u['id']), '/api/workout/delete_plan.php', ['plan_id' => $plan], $u,
    fn() => activatePlan($holder, $u['id'], $plan));
check('l\'eliminazione della scheda aspetta il blocco dell\'utente', $waiting, '');
noDeadlock($errorCode, 'attivazione della scheda');
check('la scheda attivata nel frattempo si elimina: 200, senza giorni né esercizi; l\'altra scheda e l\'utente restano', $code === 200 && leftovers($plan) === 0
    && (int) scalar("SELECT COUNT(*) FROM gym_workout_plans WHERE id = ?", [$plan]) === 0 && planCount($u) === 1 && userExists($u) && leftovers($other) === 2,
    "codice $code: " . json_encode($res));

echo "Più eliminazioni della stessa scheda, davvero contemporanee\n";
// Quattro richieste insieme su una scheda con esercizi: una la elimina, le altre aspettano e trovano la scheda già sparita
// (200, o 404 se la lettura iniziale arriva dopo la conferma). Nessuna 500, nessuno stallo nel log del server
foreach ([1, 2, 3] as $round) {
    [$u, $plan, $other] = newUserWithPlans("dlPar$round");
    $results = parallelPost(PORT_A, '/api/workout/delete_plan.php', array_fill(0, 4, ['plan_id' => $plan]), $u);
    $codes = array_map(fn($r) => $r[0], $results);
    check("giro $round: quattro delete_plan insieme rispondono tutte 200 o 404 (codici " . implode(',', $codes) . ')',
        count(array_diff($codes, [200, 404])) === 0 && in_array(200, $codes, true), json_encode($results));
    check("giro $round: la scheda non c'è più, senza giorni né esercizi; l'altra e l'utente restano", leftovers($plan) === 0
        && (int) scalar("SELECT COUNT(*) FROM gym_workout_plans WHERE id = ?", [$plan]) === 0 && planCount($u) === 1 && userExists($u) && leftovers($other) === 2, '');
}

echo "Eliminazione di un account che non c'è più\n";
// deleteRecords() senza «solo non confermati» su un utente sparito: false come prima, senza lasciare transazioni aperte
require_once $backend . '/models/User.php';
$ghost = new User($conn);
$ghost->id = 2000000000;
check('deleteRecords() su un utente inesistente ritorna false e non lascia una transazione aperta', $ghost->deleteRecords() === false && !$conn->inTransaction(), '');

echo "Log del server\n";
$log = (string) @file_get_contents(LOG_A);
check('nel log del server nessuno stallo (1213, Deadlock)', !preg_match('/deadlock|\b1213\b/i', $log), substr(implode("\n", array_slice(preg_grep('/deadlock|\b1213\b/i', explode("\n", $log)), 0, 3)), 0, 600));

finishTest();
