<?php
// Eseguito da tests/rename_day.sh (serve un database con lo schema del repo).
// Argomenti: cartella backend da provare, fase.
//
// Rinominare un giorno di una scheda (workout/update_day.php): cambia solo il nome (ripulito dagli spazi, non
// vuoto, al massimo 50 caratteri contati come caratteri), l'ordine e gli altri giorni restano, due giorni possono
// avere lo stesso nome, il giorno deve essere di una scheda dell'utente (404) e la scheda non in sola lettura
// (409), e lo storico degli allenamenti già fatti mostra il nome nuovo. Avvia il server integrato di PHP sul
// backend e chiama l'endpoint vero.
$backend = $argv[1];
require $backend . '/config/database.php';
require $backend . '/config/api_helpers.php';
require __DIR__ . '/lib/http_test.php';
require __DIR__ . '/lib/server_test.php';

const PORT_A = 8096;

foreach (['RL_WORKOUT_SAVE_USER_MAX', 'RL_REGISTER_MAX'] as $v) {
    putenv("$v=1000");
}
putenv('MAIL_DRIVER=log');

startServer($backend, PORT_A, '/tmp/rd-a.log', []);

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
// Account di prova (Gratis se $tier è 'free': 4 giorni per scheda). Ritorna ['id' =>, 'bearer' =>]
function newUser($name, $tier = 'free')
{
    global $conn;
    sql("INSERT INTO gym_users (username, email, password, tier) VALUES (?, ?, ?, ?)",
        [$name, "$name@example.test", password_hash('Prova!RenameDay2026', PASSWORD_DEFAULT), $tier]);
    $id = (int) $conn->lastInsertId();
    $token = bin2hex(random_bytes(16));
    sql("INSERT INTO gym_api_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 DAY))", [$id, hash('sha256', $token)]);
    return ['id' => $id, 'bearer' => $token];
}
// Scheda con i giorni di $names (day_order 1..n). Ritorna l'id della scheda
function newPlan($userId, array $names, $active = 1)
{
    global $conn;
    sql("INSERT INTO gym_workout_plans (user_id, name, is_active) VALUES (?, 'Scheda', ?)", [$userId, $active]);
    $plan = (int) $conn->lastInsertId();
    foreach ($names as $i => $name) {
        sql("INSERT INTO gym_workout_days (plan_id, name, day_order) VALUES (?, ?, ?)", [$plan, $name, $i + 1]);
    }
    return $plan;
}
function daysOf($planId)
{
    return array_map(fn($r) => [$r['name'], (int) $r['day_order']],
        rows("SELECT name, day_order FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order, id", [$planId]));
}
// Ids dei giorni di una scheda, nell'ordine
function dayIds($planId)
{
    return array_map('intval', array_column(rows("SELECT id FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order, id", [$planId]), 'id'));
}
function nameOf($dayId)
{
    return scalar("SELECT name FROM gym_workout_days WHERE id = ?", [$dayId]);
}
function renameDay($user, $dayId, $name, array $headers = [])
{
    return api('POST', '/api/workout/update_day.php', $user, ['day_id' => $dayId, 'name' => $name], $headers);
}
function isBadName($code, $res)
{
    return $code === 400 && ($res['code'] ?? '') === 'day_name_invalid' && is_string($res['message'] ?? null) && $res['message'] !== '';
}

echo "Nome nuovo salvato e restituito\n";
$a = newUser('rdA');
$plan = newPlan($a['id'], ['Giorno 1', 'Giorno 2', 'Giorno 3']);
[$first, $second, $third] = dayIds($plan);
[$code, $res] = renameDay($a, $second, 'Gambe');
check('200 con message e day { id, name, day_order }',
    $code === 200 && is_string($res['message'] ?? null) && array_keys($res['day'] ?? []) === ['id', 'name', 'day_order'], "codice $code: " . json_encode($res));
check('il giorno restituito è quello rinominato, con il nome nuovo e l\'ordine 2 (numeri interi)',
    ($res['day']['id'] ?? null) === $second && ($res['day']['name'] ?? null) === 'Gambe' && ($res['day']['day_order'] ?? null) === 2, json_encode($res['day'] ?? null));
check('nel database: solo il secondo giorno cambia nome, ordini e altri nomi invariati',
    daysOf($plan) === [['Giorno 1', 1], ['Gambe', 2], ['Giorno 3', 3]], json_encode(daysOf($plan)));
check('gli id dei giorni non cambiano', dayIds($plan) === [$first, $second, $third]);

echo "Spazi in testa e in coda\n";
[$code, $res] = renameDay($a, $first, "   Spinta  ");
check('«   Spinta » diventa «Spinta», nella risposta e nel database', $code === 200 && ($res['day']['name'] ?? null) === 'Spinta' && nameOf($first) === 'Spinta', "codice $code: " . json_encode($res));
[$code, $res] = renameDay($a, $first, "\u{00A0}\u{3000}Schiena\u{00A0}");
check('anche gli spazi indivisibili e larghi (non ASCII) in testa e in coda si tolgono', $code === 200 && nameOf($first) === 'Schiena', "codice $code: " . json_encode($res));
[$code, $res] = renameDay($a, $first, 'Petto  e   tricipiti');
check('gli spazi in mezzo restano com\'erano', $code === 200 && nameOf($first) === 'Petto  e   tricipiti', "codice $code: " . json_encode($res));

echo "Nome non valido\n";
$b = newUser('rdB');
$plan = newPlan($b['id'], ['Uno', 'Due']);
[$one, $two] = dayIds($plan);
$cases = [
    'vuoto' => '',
    'di soli spazi' => '   ',
    'di soli spazi e tabulazioni' => " \t \n ",
    'null' => null,
    'un numero' => 42,
    'un array' => ['Gambe'],
    'un oggetto' => ['nome' => 'Gambe'],
    'un booleano' => true,
    'di soli spazi non ASCII' => "\u{00A0}\u{3000}\u{00A0}",
];
foreach ($cases as $label => $value) {
    [$code, $res] = renameDay($b, $one, $value);
    check("nome $label: 400 day_name_invalid con un testo, nome invariato", isBadName($code, $res) && nameOf($one) === 'Uno', "codice $code: " . json_encode($res));
}
[$code, $res] = api('POST', '/api/workout/update_day.php', $b, ['day_id' => $one]);
check('nome mancante: 400 day_name_invalid, nome invariato', isBadName($code, $res) && nameOf($one) === 'Uno', "codice $code: " . json_encode($res));
[$code, $res] = api('POST', '/api/workout/update_day.php', $b, ['name' => 'Gambe']);
check('day_id mancante: 400, niente cambiato', $code === 400 && is_string($res['message'] ?? null) && daysOf($plan) === [['Uno', 1], ['Due', 2]], "codice $code: " . json_encode($res));
[$code, $res] = api('POST', '/api/workout/update_day.php', $b, null);
check('corpo vuoto: 400, niente cambiato', $code === 400 && daysOf($plan) === [['Uno', 1], ['Due', 2]], "codice $code: " . json_encode($res));
check('il testo dell\'errore sul vuoto è quello italiano e dice «non può essere vuoto»', str_contains(renameDay($b, $one, '')[1]['message'] ?? '', 'non può essere vuoto'));
sql("UPDATE gym_users SET locale = 'en' WHERE id = ?", [$b['id']]);
[$code, $res] = renameDay($b, $one, '');
check('per chi ha scelto l\'inglese il testo è inglese', isBadName($code, $res) && str_contains($res['message'], "can't be empty"), json_encode($res));
sql("UPDATE gym_users SET locale = 'it' WHERE id = ?", [$b['id']]);

echo "Nome senza niente di visibile, o con caratteri non ammessi (la regola dei bilancieri personalizzati)\n";
sql("UPDATE gym_workout_days SET name = 'Uno' WHERE id = ?", [$one]);
$invisible = [
    'solo U+200B (larghezza zero)' => "\u{200B}",
    'solo U+FEFF' => "\u{FEFF}",
    'solo caratteri di controllo' => "\x01\x07",
    'spazi e U+200B' => " \u{200B} \u{00A0}",
    'solo segni combinanti' => "\u{0301}\u{0301}",
];
foreach ($invisible as $label => $value) {
    [$code, $res] = renameDay($b, $one, $value);
    check("nome $label: 400 day_name_invalid con il testo «vuoto», nome invariato",
        isBadName($code, $res) && str_contains($res['message'], 'non può essere vuoto') && nameOf($one) === 'Uno', "codice $code: " . json_encode($res));
}
$forbidden = [
    'a capo dentro il nome' => "Gambe\nPetto",
    'tabulazione dentro il nome' => "Gambe\tPetto",
    'a capo in coda' => "Gambe\n",
    'tabulazione in coda' => "Gambe\t",
    'tabulazione in testa' => "\tGambe",
    'U+200B dentro il nome' => "Gam\u{200B}be",
    'inversione del testo (U+202E)' => "Gambe\u{202E}",
    'separatore di riga (U+2028)' => "Gambe\u{2028}Petto",
];
foreach ($forbidden as $label => $value) {
    [$code, $res] = renameDay($b, $one, $value);
    check("nome con $label: 400 day_name_invalid con il testo «caratteri non ammessi», nome invariato",
        isBadName($code, $res) && str_contains($res['message'], 'non ammessi') && nameOf($one) === 'Uno', "codice $code: " . json_encode($res));
}
sql("UPDATE gym_users SET locale = 'en' WHERE id = ?", [$b['id']]);
[$code, $res] = renameDay($b, $one, "Gambe\nPetto");
check('il testo sui caratteri non ammessi in inglese', isBadName($code, $res) && str_contains($res['message'], 'characters'), json_encode($res));
sql("UPDATE gym_users SET locale = 'it' WHERE id = ?", [$b['id']]);
$family = "\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}";
[$code, $res] = renameDay($b, $one, $family);
check('un\'emoji composta con U+200D passa (200) e si salva intera', $code === 200 && nameOf($one) === $family, "codice $code: " . json_encode($res));
[$code, $res] = renameDay($b, $one, "\u{00A0}\u{2003}Gambe\u{3000}\u{00A0}");
check('spazi indivisibili e larghi in testa e in coda: tolti, 200', $code === 200 && nameOf($one) === 'Gambe', "codice $code: " . json_encode($res));
// Un nome di partenza che è di questo caso, non lasciato dal controllo prima
sql("UPDATE gym_workout_days SET name = 'Uno' WHERE id = ?", [$one]);
$huge = 'a' . str_repeat(' ', 3000000) . 'b';
[$code, $res] = renameDay($b, $one, $huge);
check('un nome da 3 milioni di spazi in mezzo (prima: preg_replace dava null e 200 con nome vuoto): 400 day_name_invalid, nome invariato',
    isBadName($code, $res) && nameOf($one) === 'Uno', 'codice ' . $code . ': ' . substr(json_encode($res), 0, 200) . ' nome nel database: ' . json_encode(nameOf($one)));

echo "Lunghezza: al massimo 50 caratteri, contati come caratteri\n";
$lengths = [
    'lettere semplici' => 'x',
    'lettere accentate' => 'è',
    'emoji' => '💪',
];
foreach ($lengths as $label => $char) {
    $ok = str_repeat($char, 50);
    [$code, $res] = renameDay($b, $one, $ok);
    check("50 $label (" . strlen($ok) . ' byte): 200 e salvato intero', $code === 200 && nameOf($one) === $ok && ($res['day']['name'] ?? null) === $ok, "codice $code: " . json_encode($res));
    $tooLong = str_repeat($char, 51);
    [$code, $res] = renameDay($b, $one, $tooLong);
    check("51 $label: 400 day_name_invalid e il nome di prima resta", isBadName($code, $res) && nameOf($one) === $ok, "codice $code: " . json_encode($res));
}
check('il testo sulla lunghezza porta il numero 50', str_contains(renameDay($b, $one, str_repeat('y', 51))[1]['message'] ?? '', '50'));
$padded = '  ' . str_repeat('z', 50) . '  ';
[$code, $res] = renameDay($b, $one, $padded);
check('50 caratteri più spazi attorno: gli spazi non contano (si tolgono prima), 200', $code === 200 && nameOf($one) === str_repeat('z', 50), "codice $code: " . json_encode($res));
[$code, $res] = renameDay($b, $one, str_repeat('z', 25) . ' ' . str_repeat('z', 25));
check('51 caratteri con uno spazio in mezzo: 400', isBadName($code, $res), "codice $code: " . json_encode($res));
sql("UPDATE gym_workout_days SET name = ? WHERE id = ?", [str_repeat('q', 80), $two]);
[$code, $res] = renameDay($b, $two, 'Corto');
check('un nome vecchio più lungo di 50 (creato prima) si può accorciare', $code === 200 && nameOf($two) === 'Corto', "codice $code: " . json_encode($res));

echo "Stesso nome, doppioni\n";
$c = newUser('rdC');
$plan = newPlan($c['id'], ['Alfa', 'Beta', 'Gamma']);
[$alfa, $beta, $gamma] = dayIds($plan);
[$code, $res] = renameDay($c, $alfa, 'Alfa');
check('stesso nome di prima: 200 con il nome', $code === 200 && ($res['day']['name'] ?? null) === 'Alfa' && nameOf($alfa) === 'Alfa', "codice $code: " . json_encode($res));
[$code, $res] = renameDay($c, $alfa, '  Alfa ');
check('stesso nome di prima con spazi attorno: 200', $code === 200 && nameOf($alfa) === 'Alfa', "codice $code: " . json_encode($res));
[$code, $res] = renameDay($c, $beta, 'Gamma');
check('nome uguale a quello di un altro giorno della scheda: 200', $code === 200 && ($res['day']['name'] ?? null) === 'Gamma', "codice $code: " . json_encode($res));
check('i due giorni hanno lo stesso nome e restano due, con gli ordini di prima', daysOf($plan) === [['Alfa', 1], ['Gamma', 2], ['Gamma', 3]], json_encode(daysOf($plan)));
[$code, $res] = renameDay($c, $gamma, 'alfa');
check('maiuscole diverse: salvato com\'è scritto', $code === 200 && nameOf($gamma) === 'alfa', "codice $code: " . json_encode($res));

echo "Giorno di un altro utente o che non c'è\n";
$d = newUser('rdD');
$planD = newPlan($d['id'], ['Mio']);
[$mine] = dayIds($planD);
$intruder = newUser('rdE');
[$code, $res] = renameDay($intruder, $mine, 'Rubato');
check('un altro utente: 404 e nome invariato', $code === 404 && nameOf($mine) === 'Mio', "codice $code: " . json_encode($res));
[$code, $res] = renameDay($d, 999999, 'Niente');
check('giorno che non esiste: 404', $code === 404, "codice $code: " . json_encode($res));
[$code, $res] = renameDay($d, (string) $mine, 'Con id di testo');
check('l\'id come testo («"' . $mine . '"») è accettato come numero', $code === 200 && nameOf($mine) === 'Con id di testo', "codice $code: " . json_encode($res));
[$code, $res] = renameDay($intruder, $mine, '');
check('un altro utente con un nome non valido: 404 prima del 400, nome invariato', $code === 404 && nameOf($mine) === 'Con id di testo', "codice $code: " . json_encode($res));

echo "Scheda in sola lettura\n";
$e = newUser('rdF');
$plan = newPlan($e['id'], ['A', 'B', 'C', 'D', 'E']);
[$ea] = dayIds($plan);
[$code, $res] = renameDay($e, $ea, 'Nuovo');
check('Gratis con 5 giorni (tetto 4): 409 plan_read_only e nome invariato', $code === 409 && ($res['code'] ?? '') === 'plan_read_only' && nameOf($ea) === 'A', "codice $code: " . json_encode($res));
$f = newUser('rdG', 'plus');
$plan = newPlan($f['id'], ['A', 'B', 'C', 'D', 'E']);
[$fa] = dayIds($plan);
[$code, $res] = renameDay($f, $fa, 'Nuovo');
check('Plus con gli stessi 5 giorni: la scheda si può modificare, 200', $code === 200 && nameOf($fa) === 'Nuovo', "codice $code: " . json_encode($res));

echo "Solo il nome cambia\n";
$g = newUser('rdH');
$plan = newPlan($g['id'], ['Primo', 'Secondo', 'Terzo']);
$otherPlan = newPlan($g['id'], ['Primo', 'Secondo'], 0);
$target = dayIds($plan)[1];
sql("UPDATE gym_workout_days SET day_order = 7 WHERE id = ?", [$target]);
$before = rows("SELECT id, plan_id, name, day_order FROM gym_workout_days WHERE id <> ? ORDER BY id", [$target]);
$orderBefore = (int) scalar("SELECT day_order FROM gym_workout_days WHERE id = ?", [$target]);
[$code, $res] = renameDay($g, $target, 'Secondo bis');
$after = rows("SELECT id, plan_id, name, day_order FROM gym_workout_days WHERE id <> ? ORDER BY id", [$target]);
check('un ordine che non è 1..n (7) resta 7: rinominare non riordina né rinumera', $code === 200 && (int) scalar("SELECT day_order FROM gym_workout_days WHERE id = ?", [$target]) === $orderBefore && ($res['day']['day_order'] ?? null) === 7, "codice $code: " . json_encode($res));
check('gli altri giorni (di questa scheda e dell\'altra) sono identici riga per riga', $before === $after);
sql("INSERT INTO gym_exercises (name, muscle_group) VALUES ('Panca piana', 'petto')");
sql("INSERT INTO gym_workout_exercises (day_id, exercise_id, rest) VALUES (?, ?, 60)", [$target, (int) $conn->lastInsertId()]);
[$code] = renameDay($g, $target, 'Ancora');
check('gli esercizi del giorno restano', $code === 200 && (int) scalar("SELECT COUNT(*) FROM gym_workout_exercises WHERE day_id = ?", [$target]) === 1);

echo "Lo storico mostra il nome nuovo\n";
$h = newUser('rdI');
$plan = newPlan($h['id'], ['Push', 'Pull']);
[$push] = dayIds($plan);
sql("INSERT INTO gym_workout_history (user_id, date, day_id) VALUES (?, '2026-12-01 10:00:00', ?)", [$h['id'], $push]);
$historyId = (int) $conn->lastInsertId();
$dayNameInHistory = function () use ($h, $historyId) {
    [$code, $res] = api('GET', '/api/workout_history/read.php', $h);
    foreach ($res['records'] ?? [] as $record) {
        if ((int) $record['id'] === $historyId) {
            return $record['day_name'] ?? null;
        }
    }
    return "assente (codice $code)";
};
check('prima: lo storico dice «Push»', $dayNameInHistory() === 'Push', json_encode($dayNameInHistory()));
[$code] = renameDay($h, $push, 'Spinta');
check('dopo la rinomina lo stesso allenamento già fatto dice «Spinta»', $code === 200 && $dayNameInHistory() === 'Spinta', json_encode($dayNameInHistory()));

echo "Accesso\n";
[$code, $res] = api('POST', '/api/workout/update_day.php', null, ['day_id' => $push, 'name' => 'Senza sessione']);
check('senza sessione: 401 e nome invariato', $code === 401 && nameOf($push) === 'Spinta', "codice $code: " . json_encode($res));
[$code, $res] = api('GET', '/api/workout/update_day.php', $h);
check('con GET: 405 e nome invariato', $code === 405 && nameOf($push) === 'Spinta', "codice $code: " . json_encode($res));

finishTest();
