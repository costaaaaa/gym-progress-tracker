<?php
// Eseguito da tests/delete_locks.sh (serve un database con lo schema del repo).
// Argomenti: cartella backend da provare, fase.
//
// Eliminare un account (User::deleteRecords) o una scheda (WorkoutPlan::delete) prende i blocchi nell'ordine degli
// altri scrittori: prima la riga dell'utente, poi le schede, poi i giorni. Così le richieste contemporanee si mettono
// in fila invece di finire in stallo (1213, risposta 500 o 503). Avvia il server integrato di PHP sul backend (4
// processi) e chiama gli endpoint veri; per ogni caso una connessione di prova fa la prima operazione con le stesse
// istruzioni, nello stesso ordine, del codice corretto, e la lascia a metà mentre l'endpoint vero fa la seconda.
// Lo stesso vale per la rinomina d'ufficio di un utente segnalato (admin/reports.php, rename_user): prima la riga dell'utente,
// poi la segnalazione, che l'eliminazione dell'account azzera con ON DELETE SET NULL.
// E per la rinomina d'ufficio di un gruppo segnalato (rename_group): prima la riga del gruppo, che l'eliminazione dell'account del
// proprietario cancella a cascata, poi la segnalazione, di cui azzera group_id (ON DELETE SET NULL).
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
// Un admin: account di prova con is_admin (admin/reports.php, rename_user). Ritorna ['id' =>, 'bearer' =>] come newUser
function newAdmin($name)
{
    $a = newUser($name);
    sql("UPDATE gym_users SET is_admin = 1 WHERE id = ?", [$a['id']]);
    return $a;
}
// Una segnalazione aperta su un membro. Ritorna l'id della segnalazione
function newMemberReport($u)
{
    global $conn;
    sql("INSERT INTO gym_reports (target, target_user_id, target_label, reason) VALUES ('member', ?, 'Membro', 'Nome non adatto')", [$u['id']]);
    return (int) $conn->lastInsertId();
}
function reportRow($id)
{
    return rows("SELECT status, target_user_id, decision_note FROM gym_reports WHERE id = ?", [$id])[0];
}
function usernameOf($u)
{
    return scalar("SELECT username FROM gym_users WHERE id = ?", [$u['id']]);
}
// Un gruppo di $owner, con $owner come membro owner, e una segnalazione aperta sul suo nome (admin/reports.php, rename_group).
// Ritorna [id del gruppo, id della segnalazione]
function newGroupWithReport($owner, $name)
{
    global $conn;
    sql("INSERT INTO gym_groups (name, type, owner_user_id, invite_code) VALUES (?, 'friends', ?, ?)", [$name, $owner['id'], substr(bin2hex(random_bytes(5)), 0, 10)]);
    $group = (int) $conn->lastInsertId();
    sql("INSERT INTO gym_group_members (group_id, user_id, role, share_consent_at) VALUES (?, ?, 'owner', NOW())", [$group, $owner['id']]);
    sql("INSERT INTO gym_reports (target, group_id, target_label, reason) VALUES ('group_name', ?, ?, 'Nome non adatto')", [$group, $name]);
    return [$group, (int) $conn->lastInsertId()];
}
function groupRow($id)
{
    $r = rows("SELECT name, admin_renames FROM gym_groups WHERE id = ?", [$id]);
    return $r ? $r[0] : null;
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
// La riga del gruppo, come la prende l'eliminazione dell'account quando la cascata (fk_groups_owner) cancella il gruppo: subito dopo
// la cascata azzera group_id nelle segnalazioni (fk_reports_group, SET NULL), che finishAccountDelete fa con la DELETE dell'utente
function holdGroupLock($h, $groupId)
{
    $h->prepare("SELECT id FROM gym_groups WHERE id = ? FOR UPDATE")->execute([$groupId]);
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

echo "Rinominare un utente segnalato mentre elimina l'account\n";
// La connessione di prova fa quello che fa User::deleteRecords, a metà (utente, schede, giorni) e non conferma; admin/reports.php
// vero (rename_user) aspetta la riga dell'utente prima di toccare la segnalazione. Alla conferma l'eliminazione azzera
// target_user_id della segnalazione (ON DELETE SET NULL): se la rinomina l'avesse già chiusa, ognuna aspetterebbe l'altra (1213)
$admin = newAdmin('dlRenAdm');
$u = newUser('dlRenAcc');
newPlan($u['id'], ['A', 'B']);
$report = newMemberReport($u);
[$errorCode, $code, $res, $waiting] = contend($holder, fn($h) => startAccountDelete($h, $u['id']), '/api/admin/reports.php',
    ['action' => 'rename_user', 'id' => $report, 'note' => 'Nome non adatto', 'username' => 'dlRenAccNew'], $admin, fn() => finishAccountDelete($holder, $u['id']));
check('la rinomina aspetta (non è finita dopo due secondi)', $waiting, '');
noDeadlock($errorCode, 'eliminazione dell\'account');
check('la rinomina trova l\'account eliminato: 409 user_gone', $code === 409 && ($res['code'] ?? null) === 'user_gone', "codice $code: " . json_encode($res));
$r = reportRow($report);
check('l\'account non c\'è più; la segnalazione resta aperta, senza utente e senza motivazione', !userExists($u) && $r['status'] === 'open' && $r['target_user_id'] === null
    && $r['decision_note'] === null, json_encode($r));

echo "Rinominare un utente segnalato, senza concorrenza\n";
$u = newUser('dlRenOk');
$report = newMemberReport($u);
[$code, $res] = api('POST', '/api/admin/reports.php', $admin, ['action' => 'rename_user', 'id' => $report, 'note' => 'Nome non adatto', 'username' => 'dlRenOkNew']);
$r = reportRow($report);
check('la rinomina riesce: 200, nuovo nome, segnalazione accolta con la motivazione', $code === 200 && ($res['username'] ?? null) === 'dlRenOkNew' && usernameOf($u) === 'dlRenOkNew'
    && $r['status'] === 'resolved' && $r['decision_note'] === 'Nome non adatto' && (int) $r['target_user_id'] === $u['id'], "codice $code: " . json_encode($res) . ' ' . json_encode($r));
[$code, $res] = api('POST', '/api/admin/reports.php', $admin, ['action' => 'rename_user', 'id' => $report, 'note' => 'Ancora', 'username' => 'dlRenOkTwo']);
check('una seconda rinomina sulla stessa segnalazione: 409 already_closed, il nome non cambia', $code === 409 && ($res['code'] ?? null) === 'already_closed' && usernameOf($u) === 'dlRenOkNew', "codice $code: " . json_encode($res));
$u2 = newUser('dlRenTaken');
$report = newMemberReport($u2);
[$code, $res] = api('POST', '/api/admin/reports.php', $admin, ['action' => 'rename_user', 'id' => $report, 'note' => 'Nome non adatto', 'username' => 'dlRenOkNew']);
$r = reportRow($report);
check('un nome già preso: 409 username_taken, la segnalazione resta aperta', $code === 409 && ($res['code'] ?? null) === 'username_taken' && $r['status'] === 'open' && usernameOf($u2) === 'dlRenTaken',
    "codice $code: " . json_encode($res));
$gone = newUser('dlRenGone');
$report = newMemberReport($gone);
sql("DELETE FROM gym_users WHERE id = ?", [$gone['id']]);
[$code, $res] = api('POST', '/api/admin/reports.php', $admin, ['action' => 'rename_user', 'id' => $report, 'note' => 'Nome non adatto', 'username' => 'dlRenGoneNew']);
$r = reportRow($report);
check('con l\'utente già eliminato: 409 user_gone, la segnalazione resta aperta', $code === 409 && ($res['code'] ?? null) === 'user_gone' && $r['status'] === 'open' && $r['target_user_id'] === null,
    "codice $code: " . json_encode($res) . ' ' . json_encode($r));

echo "Rinomina ed eliminazione dell'account insieme, in due richieste vere\n";
// Due richieste vere partite allo stesso istante, in processi a sé: l'utente elimina l'account, l'admin lo rinomina. Nelle prove la
// rinomina finisce sempre prima (200 e 200, anche con il codice senza la correzione), forse perché user/delete.php verifica la
// password prima di aprire la transazione: il caso non prova la concorrenza (la provano i casi con la connessione di prova). Controlla
// solo che, insieme, le due richieste finiscano in uno stato coerente: l'eliminazione riesce sempre, la rinomina riesce (poi l'account
// sparisce) o trova l'account già eliminato (409 user_gone). Nessuna 500, nessuno stallo
foreach ([1, 2, 3, 4, 5, 6] as $round) {
    $u = newUser("dlRenPar$round");
    newPlan($u['id'], ['A', 'B', 'C']);
    $report = newMemberReport($u);
    $start = microtime(true) + 1.0;
    $rename = startPost(PORT_A, '/api/admin/reports.php', ['action' => 'rename_user', 'id' => $report, 'note' => 'Nome non adatto', 'username' => "dlRenParNew$round"], $admin, $start);
    $delete = startPost(PORT_A, '/api/user/delete.php', ['password' => PW], $u, $start);
    [$renameCode, $renameRes] = waitPost($rename);
    [$deleteCode, $deleteRes] = waitPost($delete);
    $r = reportRow($report);
    $renamed = $renameCode === 200 && ($renameRes['username'] ?? null) === "dlRenParNew$round" && $r['status'] === 'resolved';
    $userGone = $renameCode === 409 && ($renameRes['code'] ?? null) === 'user_gone' && $r['status'] === 'open';
    check("giro $round: l'eliminazione risponde 200 e la rinomina 200 o 409 user_gone (risposte $deleteCode e $renameCode)", $deleteCode === 200 && ($renamed || $userGone),
        json_encode([$deleteRes, $renameRes, $r]));
    check("giro $round: l'account non c'è più e la segnalazione non ha più l'utente", !userExists($u) && $r['target_user_id'] === null, json_encode($r));
}

echo "Rinominare un gruppo segnalato mentre il proprietario elimina l'account\n";
// La connessione di prova fa quello che fa user/delete.php fino alla cascata: la riga dell'utente e quella del gruppo (che la
// cascata cancella); poi la DELETE dell'utente azzera group_id nella segnalazione. admin/reports.php vero (rename_group) aspetta
// la riga del gruppo prima di toccare la segnalazione: se l'avesse già chiusa, ognuna aspetterebbe l'altra (1213)
$owner = newUser('dlGrpOwn');
[$group, $report] = newGroupWithReport($owner, 'Gruppo da rinominare');
[$errorCode, $code, $res, $waiting] = contend($holder, function ($h) use ($owner, $group) {
    holdUserLock($h, $owner['id']);
    holdGroupLock($h, $group);
}, '/api/admin/reports.php', ['action' => 'rename_group', 'id' => $report, 'note' => 'Nome non adatto', 'name' => 'Gruppo rinominato'], $admin, fn() => finishAccountDelete($holder, $owner['id']));
check('la rinomina del gruppo aspetta (non è finita dopo due secondi)', $waiting, '');
noDeadlock($errorCode, 'eliminazione dell\'account del proprietario');
check('la rinomina trova il gruppo eliminato: 409 group_gone', $code === 409 && ($res['code'] ?? null) === 'group_gone', "codice $code: " . json_encode($res));
$r = reportRow($report);
check('l\'account e il gruppo non ci sono più; la segnalazione resta aperta, senza gruppo e senza motivazione', !userExists($owner) && groupRow($group) === null
    && $r['status'] === 'open' && $r['decision_note'] === null && scalar("SELECT group_id FROM gym_reports WHERE id = ?", [$report]) === null, json_encode($r));

echo "Rinominare un gruppo segnalato, senza concorrenza\n";
$owner = newUser('dlGrpOk');
[$group, $report] = newGroupWithReport($owner, 'Gruppo ok');
[$code, $res] = api('POST', '/api/admin/reports.php', $admin, ['action' => 'rename_group', 'id' => $report, 'note' => 'Nome non adatto', 'name' => 'Gruppo ok nuovo']);
$r = reportRow($report);
check('la rinomina riesce: 200, nuovo nome (una rinomina d\'ufficio), segnalazione accolta con la motivazione e ancora sul gruppo', $code === 200 && ($res['name'] ?? null) === 'Gruppo ok nuovo'
    && groupRow($group)['name'] === 'Gruppo ok nuovo' && (int) groupRow($group)['admin_renames'] === 1 && $r['status'] === 'resolved' && $r['decision_note'] === 'Nome non adatto'
    && (int) scalar("SELECT group_id FROM gym_reports WHERE id = ?", [$report]) === $group, "codice $code: " . json_encode($res) . ' ' . json_encode($r));
$owner = newUser('dlGrpGone');
[$group, $report] = newGroupWithReport($owner, 'Gruppo sparito');
sql("DELETE FROM gym_groups WHERE id = ?", [$group]);
[$code, $res] = api('POST', '/api/admin/reports.php', $admin, ['action' => 'rename_group', 'id' => $report, 'note' => 'Nome non adatto', 'name' => 'Gruppo sparito nuovo']);
$r = reportRow($report);
check('con il gruppo già eliminato: 409 group_gone, la segnalazione resta aperta', $code === 409 && ($res['code'] ?? null) === 'group_gone' && $r['status'] === 'open',
    "codice $code: " . json_encode($res) . ' ' . json_encode($r));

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
