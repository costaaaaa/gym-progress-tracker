<?php
// Eseguito da tests/correggi_serie.sh (serve un database con lo schema del repo).
// Argomenti: cartella backend da provare, fase.
//
// Correzione di una serie di un allenamento già salvato (workout_history/update_set.php) e `id` delle serie in
// workout_history/read.php: avvia il server integrato di PHP sul backend e chiama gli endpoint veri.
$backend = $argv[1];
require $backend . '/config/database.php';
require $backend . '/lib/workout_set_rules.php';
require __DIR__ . '/lib/http_test.php';
require __DIR__ . '/lib/server_test.php';

const PORT_A = 8093;  // limiti alti, 4 processi (per le correzioni contemporanee)
const PORT_B = 8092;  // al massimo 3 correzioni per utente

foreach (['RL_WORKOUT_SAVE_USER_MAX', 'RL_REGISTER_MAX'] as $v) {
    putenv("$v=1000");
}
putenv('MAIL_DRIVER=log');

startServer($backend, PORT_A, '/tmp/cs-a.log', ['PHP_CLI_SERVER_WORKERS' => '4']);
startServer($backend, PORT_B, '/tmp/cs-b.log', ['RL_SET_CORRECT_USER_MAX' => '3']);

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
function api($method, $path, $auth = null, $body = null, $port = PORT_A, $extra = [])
{
    return httpApi($port, $method, $path, $auth, $body, $extra);
}
// Account di prova (livello Pro: salvare senza giorno di scheda non dà 403). Ritorna ['id' =>, 'bearer' =>]
function newUser($name, $unit = 'kg', $locale = 'it')
{
    global $conn;
    sql("INSERT INTO gym_users (username, email, password, tier, weight_unit, locale) VALUES (?, ?, ?, 'pro', ?, ?)",
        [$name, "$name@example.test", password_hash('Prova!Serie2026', PASSWORD_DEFAULT), $unit, $locale]);
    $id = (int) $conn->lastInsertId();
    $token = bin2hex(random_bytes(16));
    sql("INSERT INTO gym_api_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 DAY))", [$id, hash('sha256', $token)]);
    return ['id' => $id, 'bearer' => $token];
}
function exerciseId($n)
{
    return (int) scalar("SELECT id FROM gym_exercises ORDER BY id LIMIT 1 OFFSET " . (int) $n);
}
// Salva un allenamento con record_workout.php (premi, livelli e volume veri). Serie:
//   esercizio 1: riscaldamento 20 x 10, lavoro 100 x 5, lavoro 100 x 5 con tecnica «Drop set»
//   esercizio 2: lavoro 50 x 10
// Volume: 500 + 500 + 500 = 1500 (il riscaldamento non conta).
function saveWorkout($user, $port = PORT_A)
{
    $e1 = exerciseId(0);
    $e2 = exerciseId(1);
    $records = [
        ['exercise_id' => $e1, 'set_number' => 1, 'weight' => 20, 'reps' => 10, 'is_warmup' => true, 'seconds_from_start' => 120],
        ['exercise_id' => $e1, 'set_number' => 2, 'weight' => 100, 'reps' => 5],
        ['exercise_id' => $e1, 'set_number' => 3, 'weight' => 100, 'reps' => 5, 'intensity_technique' => 'Drop set'],
        ['exercise_id' => $e2, 'set_number' => 1, 'weight' => 50, 'reps' => 10],
    ];
    return api('POST', '/api/workout/record_workout.php', $user, [
        'workout_records' => $records,
        'start_time' => gmdate('Y-m-d\TH:i:s\Z', time() - 1800),
        'duration_seconds' => 1500,
    ], $port);
}
function history($user, $port = PORT_A)
{
    $r = api('GET', '/api/workout_history/read.php', $user, null, $port);
    return $r[0] === 200 ? $r[1]['records'] : [];
}
// Tutte le serie dell'allenamento $workoutId come elenco piatto, nell'ordine di read.php
function flatSets($user, $workoutId)
{
    foreach (history($user) as $w) {
        if ((int) $w['id'] !== (int) $workoutId) continue;
        $out = [];
        foreach ($w['exercises'] as $ex) foreach ($ex['sets'] as $s) $out[] = $s + ['exercise_id' => $ex['exercise_id']];
        return $out;
    }
    return [];
}
function fix($user, $setId, $weight, $reps, $technique = null, $port = PORT_A, $extra = [])
{
    $body = ['set_id' => $setId, 'weight' => $weight, 'reps' => $reps];
    if ($technique !== null) $body['intensity_technique'] = $technique;
    return api('POST', '/api/workout_history/update_set.php', $user, $body, $port, $extra);
}
function volume($userId)
{
    return (float) scalar("SELECT lifetime_volume_kg FROM gym_user_gamification WHERE user_id = ?", [$userId]);
}
// True se $value è un numero uguale a $expected (JSON non distingue 1500 da 1500.0)
function isNum($value, $expected)
{
    return (is_int($value) || is_float($value)) && abs($value - $expected) < 0.001;
}
function setRow($setId)
{
    return rows("SELECT * FROM gym_workout_sets WHERE id = ?", [$setId])[0] ?? null;
}
// Tutto ciò che la correzione non deve toccare: riga di gamification (senza il volume e updated_at), premi
// dell'allenamento, livelli per esercizio, registro dello streak, traguardi
function untouched($userId, $workoutId)
{
    $gam = rows("SELECT * FROM gym_user_gamification WHERE user_id = ?", [$userId])[0] ?? [];
    unset($gam['lifetime_volume_kg'], $gam['updated_at']);
    return json_encode([
        $gam,
        rows("SELECT * FROM gym_workout_rewards WHERE workout_id = ? ORDER BY workout_id", [$workoutId]),
        rows("SELECT * FROM gym_workout_exercise_rewards WHERE workout_id = ? ORDER BY exercise_id", [$workoutId]),
        rows("SELECT * FROM gym_exercise_gamification WHERE user_id = ? ORDER BY exercise_id", [$userId]),
        rows("SELECT * FROM gym_streak_weeks WHERE user_id = ? ORDER BY 2", [$userId]),
        rows("SELECT achievement_key FROM gym_achievements WHERE user_id = ? ORDER BY achievement_key", [$userId]),
    ]);
}
function rateAttempts($userId)
{
    return (int) scalar("SELECT COALESCE(SUM(attempts), 0) FROM gym_rate_limits WHERE rate_key = ?", ['workout:setfix:user:' . $userId]);
}
// Richieste POST contemporanee in processi veri: ogni corpo parte da un processo PHP a sé, tutti allo stesso istante.
// Ritorna [[codice HTTP, JSON], ...]
function parallelPost($path, array $bodies, $auth, $port = PORT_A)
{
    $script = '/tmp/cs-par.php';
    file_put_contents($script, '<?php $t = (float)$argv[1]; while (microtime(true) < $t) usleep(200);
        $c = stream_context_create(["http" => ["method" => "POST", "header" => "Content-Type: application/json\r\n" . $argv[5], "content" => $argv[3], "ignore_errors" => true, "timeout" => 30]]);
        $r = file_get_contents("http://127.0.0.1:" . $argv[2] . $argv[4], false, $c);
        $h = function_exists("http_get_last_response_headers") ? http_get_last_response_headers() : ($http_response_header ?? []);
        preg_match("/ (\d{3})/", $h[0] ?? "", $m); echo ($m[1] ?? 0), " ", $r;');
    $start = microtime(true) + 1.0;
    $procs = [];
    $pipes = [];
    foreach ($bodies as $i => $b) {
        $procs[$i] = proc_open(['php', $script, (string) $start, (string) $port, json_encode($b), $path, "Authorization: Bearer {$auth['bearer']}\r\n"], [1 => ['pipe', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes[$i]);
    }
    $out = [];
    foreach ($procs as $i => $p) {
        $raw = stream_get_contents($pipes[$i][1]);
        proc_close($p);
        $out[] = [(int) substr($raw, 0, 3), json_decode(substr($raw, 4), true)];
    }
    return $out;
}

// Registro delle UPDATE su gym_workout_sets: serve a provare che una correzione identica non scrive nulla
sql("CREATE TABLE zz_set_updates (n INT AUTO_INCREMENT PRIMARY KEY, set_id INT)");
sql("CREATE TRIGGER zz_set_updates_t AFTER UPDATE ON gym_workout_sets FOR EACH ROW INSERT INTO zz_set_updates (set_id) VALUES (NEW.id)");
function updatesOf($setId)
{
    return (int) scalar("SELECT COUNT(*) FROM zz_set_updates WHERE set_id = ?", [$setId]);
}

echo "Regola del volume di una serie (pura)\n";
check('lavoro 100 x 5 = 500', workout_set_volume('100.00', '5', false) === 500.0);
check('riscaldamento = 0', workout_set_volume('100.00', '5', true) === 0.0);
check('peso 0 = 0', workout_set_volume('0.00', '12', false) === 0.0);
check('ripetizioni «8-10» come nel salvataggio (il massimo)', workout_set_volume('50.00', '8-10', false) === 500.0);
check('ripetizioni non leggibili = 0', workout_set_volume('50.00', 'x', false) === 0.0);

echo "read.php: ogni serie porta il suo id\n";
$a = newUser('csa');
$b = newUser('csb');
$r = saveWorkout($a);
check('salvataggio di prova: 201', $r[0] === 201, $r[2]);
$workoutId = (int) ($r[1]['id'] ?? 0);
check('volume dopo il salvataggio: 1500', volume($a['id']) === 1500.0);
$sets = flatSets($a, $workoutId);
check('4 serie, ciascuna con un id intero e diverso', count($sets) === 4 && count(array_unique(array_column($sets, 'id'))) === 4
    && count(array_filter(array_column($sets, 'id'), 'is_int')) === 4, json_encode($sets));
$ids = array_column($sets, 'id');
check('gli id sono quelli delle righe di gym_workout_sets', array_map('intval', array_column(rows("SELECT id FROM gym_workout_sets WHERE workout_history_id = ? ORDER BY id", [$workoutId]), 'id')) === $ids);
[$warm, $w1, $w2, $ex2] = $ids;
check('i campi di prima ci sono ancora', isset($sets[1]['set_number'], $sets[1]['weight'], $sets[1]['reps'], $sets[1]['is_warmup'])
    && array_key_exists('intensity_technique', $sets[1]) && array_key_exists('seconds_from_start', $sets[1]) && $sets[0]['seconds_from_start'] === 120);

echo "Senza accesso\n";
$r = api('POST', '/api/workout_history/update_set.php', null, ['set_id' => $w1, 'weight' => 90, 'reps' => 5]);
check('senza token: 401', $r[0] === 401 && ($r[1]['success'] ?? null) === false, $r[2]);
check('la serie non è cambiata', setRow($w1)['weight'] === '100.00');

echo "Correzione riuscita\n";
$before = untouched($a['id'], $workoutId);
$r = fix($a, $w1, 102.5, 5);
check('peso su: 200 e success', $r[0] === 200 && ($r[1]['success'] ?? null) === true, $r[2]);
check('la risposta ha la serie com\'è ora', ($r[1]['set']['id'] ?? null) === $w1 && ($r[1]['set']['weight'] ?? null) === '102.50' && ($r[1]['set']['reps'] ?? null) === '5'
    && ($r[1]['set']['set_number'] ?? null) === 2 && ($r[1]['set']['is_warmup'] ?? null) === false && array_key_exists('intensity_technique', $r[1]['set'] ?? []), $r[2]);
check('la risposta ha il tonnellaggio nuovo (1500 + 12,5)', isNum($r[1]['lifetime_volume_kg'] ?? null, 1512.5), $r[2]);
$readSet = flatSets($a, $workoutId)[1];
unset($readSet['exercise_id']);
check('la serie in risposta è identica a quella di read.php (stessi campi, stesso ordine, stessi tipi)', ($r[1]['set'] ?? null) === $readSet, json_encode($r[1]['set'] ?? null) . ' / ' . json_encode($readSet));
check('read.php rilegge il peso nuovo', flatSets($a, $workoutId)[1]['weight'] === '102.50');
check('volume nel database: 1512,5', volume($a['id']) === 1512.5);

$r = fix($a, $w1, 102.5, 3);
check('ripetizioni giù: volume 1512,5 − 2 × 102,5 = 1307,5', $r[0] === 200 && isNum($r[1]['lifetime_volume_kg'] ?? null, 1307.5) && volume($a['id']) === 1307.5, $r[2]);
check('ripetizioni salvate come testo «3»', setRow($w1)['reps'] === '3');

$r = fix($a, $w2, 0, 5);
check('peso 0: 200, volume −500', $r[0] === 200 && volume($a['id']) === 807.5 && setRow($w2)['weight'] === '0.00', $r[2]);

$r = fix($a, $w2, 100, '05');
check('ripetizioni «05»: accettate e salvate come «5»; volume torna +500', $r[0] === 200 && setRow($w2)['reps'] === '5' && volume($a['id']) === 1307.5, $r[2]);
check('tecnica assente nella richiesta = nessuna: il «Drop set» di questa serie è tolto', setRow($w2)['intensity_technique'] === null);

echo "Cosa non cambia\n";
check('punti, livelli, premi, streak e traguardi sono identici', untouched($a['id'], $workoutId) === $before);
$s = setRow($w1);
check('esercizio, numero di serie, riscaldamento e secondi non cambiano', (int) $s['exercise_id'] === exerciseId(0) && (int) $s['set_number'] === 2 && (int) $s['is_warmup'] === 0 && (int) $s['workout_history_id'] === $workoutId);

echo "Tecnica\n";
$r = fix($a, $w1, 100, 5, 'Rest-pause');
check('tecnica su una serie allenante: salvata', $r[0] === 200 && setRow($w1)['intensity_technique'] === 'Rest-pause' && ($r[1]['set']['intensity_technique'] ?? null) === 'Rest-pause', $r[2]);
$r = fix($a, $w1, 100, 5, '   ');
check('tecnica di soli spazi: nessuna', $r[0] === 200 && setRow($w1)['intensity_technique'] === null, $r[2]);
$r = fix($a, $w2, 100, 5, '');
check('stringa vuota: nessuna', $r[0] === 200 && setRow($w2)['intensity_technique'] === null);
$r = fix($a, $w2, 100, 5, str_repeat('a', 100));
check('tecnica di 100 caratteri: ammessa', $r[0] === 200 && mb_strlen(setRow($w2)['intensity_technique']) === 100, $r[2]);
$r = fix($a, $w2, 100, 6, str_repeat('a', 101));
check('tecnica di 101 caratteri: 400 invalid_technique e serie invariata', $r[0] === 400 && ($r[1]['code'] ?? null) === 'invalid_technique' && setRow($w2)['reps'] === '5', $r[2]);
$r = api('POST', '/api/workout_history/update_set.php', $a, ['set_id' => $w2, 'weight' => 100, 'reps' => 5, 'intensity_technique' => 5]);
check('tecnica non stringa: 400 invalid_technique', $r[0] === 400 && ($r[1]['code'] ?? null) === 'invalid_technique', $r[2]);
$before = volume($a['id']);
$r = fix($a, $warm, 25, 10, 'Drop set');
check('riscaldamento con tecnica: 200, la tecnica resta NULL', $r[0] === 200 && setRow($warm)['intensity_technique'] === null && array_key_exists('intensity_technique', $r[1]['set'] ?? []) && $r[1]['set']['intensity_technique'] === null, $r[2]);
check('riscaldamento: peso cambiato, resta di riscaldamento e volume invariato', setRow($warm)['weight'] === '25.00' && (int) setRow($warm)['is_warmup'] === 1 && volume($a['id']) === $before && isNum($r[1]['lifetime_volume_kg'] ?? null, $before), $r[2]);
check('riscaldamento: secondi dall\'inizio invariati', (int) setRow($warm)['seconds_from_start'] === 120);

echo "Valori fuori limite\n";
$base = setRow($w1);
$volBase = volume($a['id']);
$bad = [
    ['peso -1', -1, 5, 'invalid_weight'],
    ['peso 1000', 1000, 5, 'invalid_weight'],
    ['peso 999,995', 999.995, 5, 'invalid_weight'],
    ['peso testo', 'abc', 5, 'invalid_weight'],
    ['peso null', null, 5, 'invalid_weight'],
    ['ripetizioni 0', 100, 0, 'invalid_reps'],
    ['ripetizioni 251', 100, 251, 'invalid_reps'],
    ['ripetizioni 1,5', 100, 1.5, 'invalid_reps'],
    ['ripetizioni «1.5»', 100, '1.5', 'invalid_reps'],
    ['ripetizioni testo', 100, 'abc', 'invalid_reps'],
    ['ripetizioni null', 100, null, 'invalid_reps'],
    ['ripetizioni «8-10»', 100, '8-10', 'invalid_reps'],
];
foreach ($bad as [$label, $weight, $reps, $code]) {
    $r = api('POST', '/api/workout_history/update_set.php', $a, ['set_id' => $w1, 'weight' => $weight, 'reps' => $reps]);
    check("$label: 400 $code", $r[0] === 400 && ($r[1]['code'] ?? null) === $code && ($r[1]['success'] ?? null) === false, $r[2]);
}
check('estremi ammessi: peso 999,99 e ripetizioni 250', fix($a, $w1, 999.99, 250)[0] === 200);
check('estremi ammessi: peso 0 e ripetizioni 1', fix($a, $w1, 0, 1)[0] === 200);
fix($a, $w1, 100, 5);
foreach ([['set_id mancante', null], ['set_id 0', 0], ['set_id testo', 'x'], ['set_id negativo', -4], ['set_id decimale', 1.5]] as [$label, $id]) {
    $body = ['weight' => 100, 'reps' => 5];
    if ($id !== null) $body['set_id'] = $id;
    $r = api('POST', '/api/workout_history/update_set.php', $a, $body);
    check("$label: 400 invalid_set", $r[0] === 400 && ($r[1]['code'] ?? null) === 'invalid_set', $r[2]);
}
$r = api('POST', '/api/workout_history/update_set.php', $a, null);
check('senza corpo: 400', $r[0] === 400 && ($r[1]['success'] ?? null) === false, $r[2]);
check('nessuna serie cambiata dai rifiuti', setRow($w1)['weight'] === $base['weight'] && setRow($w1)['reps'] === $base['reps'] && volume($a['id']) === $volBase);
$r = fix($a, $w1, 1000, 5);
check('messaggio in italiano', ($r[1]['message'] ?? '') === 'Peso non valido: usa un valore tra 0 e 999,99 kg.', $r[2]);
$lb = newUser('cslb', 'lb', 'en');
$rl = saveWorkout($lb);
$lbSets = flatSets($lb, (int) ($rl[1]['id'] ?? 0));
$r = fix($lb, $lbSets[1]['id'], 1000.5, 5);
check('chi usa le libbre (account in inglese): il messaggio dice il limite in libbre', ($r[1]['message'] ?? '') === 'Invalid weight: use a value between 0 and 2204.5 lb.', $r[2]);
$r = fix($a, $w1, 100, 251);
check('messaggio delle ripetizioni', ($r[1]['message'] ?? '') === 'Ripetizioni non valide: usa un numero intero tra 1 e 250.', $r[2]);
$r = fix($lb, $lbSets[1]['id'], 45.36, 5);
check('chi usa le libbre manda kg: il corpo è sempre in kg', $r[0] === 200 && setRow($lbSets[1]['id'])['weight'] === '45.36', $r[2]);

echo "Serie di un altro utente o che non esiste\n";
$before = untouched($a['id'], $workoutId);
$bw = setRow($w1)['weight'];
$volA = volume($a['id']);
$r = fix($b, $w1, 1, 1);
check('serie di un altro: 404 not_found', $r[0] === 404 && ($r[1]['code'] ?? null) === 'not_found' && ($r[1]['success'] ?? null) === false, $r[2]);
$r2 = fix($b, 999999, 1, 1);
check('serie che non esiste: 404 con la stessa risposta', $r2[0] === 404 && $r2[2] === $r[2], $r2[2]);
check('la serie e il tonnellaggio di A non sono cambiati', setRow($w1)['weight'] === $bw && volume($a['id']) === $volA && untouched($a['id'], $workoutId) === $before);
check('B non ha toccato il proprio tonnellaggio', scalar("SELECT COUNT(*) FROM gym_user_gamification WHERE user_id = ? AND lifetime_volume_kg <> 0", [$b['id']]) == 0);
$r = fix($lb, $w1, 1, 1);
check('404 in inglese (account in inglese)', $r[0] === 404 && ($r[1]['message'] ?? '') === "Set not found or it doesn't belong to the current user.", $r[2]);

echo "Correzione identica: nessuna scrittura\n";
$set = setRow($w1);
$updates = updatesOf($w1);
$attempts = rateAttempts($a['id']);
$r = fix($a, $w1, (float) $set['weight'], (int) $set['reps'], $set['intensity_technique']);
check('200 e success', $r[0] === 200 && ($r[1]['success'] ?? null) === true, $r[2]);
check('la risposta ha la serie com\'è e il tonnellaggio', ($r[1]['set']['weight'] ?? null) === $set['weight'] && isNum($r[1]['lifetime_volume_kg'] ?? null, volume($a['id'])), $r[2]);
check('nessuna UPDATE sulla serie', updatesOf($w1) === $updates);
check('non conta nel limite di frequenza', rateAttempts($a['id']) === $attempts);
$r = fix($a, $w1, '100', '5');
check('stessi valori scritti come testo: nessuna scrittura', $r[0] === 200 && updatesOf($w1) === $updates);
$r = fix($a, $w1, 100.001, 5);
check('100,001 si arrotonda a 100: nessuna scrittura', $r[0] === 200 && updatesOf($w1) === $updates && setRow($w1)['weight'] === '100.00');
$before2 = updatesOf($w1);
fix($a, $w1, 101, 5);
check('un valore diverso scrive una volta', updatesOf($w1) === $before2 + 1);
fix($a, $w1, 100, 5);

echo "Rimandare il valore com'è salvato è sempre una correzione identica\n";
// Cosa scrive davvero il salvataggio (record_workout.php + WorkoutSet::create): le ripetizioni come testo tagliato ("05" resta
// "05"), la tecnica tagliata (di soli spazi diventa "", mancante o vuota NULL)
$sv = newUser('csverbatim');
$rsv = api('POST', '/api/workout/record_workout.php', $sv, [
    'workout_records' => [
        ['exercise_id' => exerciseId(0), 'set_number' => 1, 'weight' => 60, 'reps' => '05', 'intensity_technique' => '   '],
        ['exercise_id' => exerciseId(0), 'set_number' => 2, 'weight' => 60, 'reps' => 8, 'intensity_technique' => '  Rest Pause '],
        ['exercise_id' => exerciseId(0), 'set_number' => 3, 'weight' => 60, 'reps' => 8, 'intensity_technique' => ''],
        ['exercise_id' => exerciseId(0), 'set_number' => 4, 'weight' => 60, 'reps' => 8],
    ],
    'start_time' => gmdate('Y-m-d\TH:i:s\Z', time() - 1800),
    'duration_seconds' => 1500,
]);
$vs = flatSets($sv, (int) ($rsv[1]['id'] ?? 0));
$stored = array_map(fn($x) => setRow($x['id']), $vs);
check('il salvataggio scrive "05", la tecnica di soli spazi come "", quella con spazi tagliata, vuota e mancante come NULL',
    $stored[0]['reps'] === '05' && $stored[0]['intensity_technique'] === '' && $stored[1]['intensity_technique'] === 'Rest Pause'
    && $stored[2]['intensity_technique'] === null && $stored[3]['intensity_technique'] === null, json_encode($stored));
foreach ([
    ['"05" com\'è salvato (tecnica ""): rimandato com\'è', 0, 60, '05', null],
    ['"05" e "5" sono le stesse ripetizioni', 0, 60, 5, ''],
    ['tecnica salvata "" e rimandata di soli spazi', 0, 60, '05', '   '],
    ['tecnica salvata "" e rimandata NULL/assente', 0, 60, 5, null],
    ['tecnica salvata tagliata e rimandata con gli spazi', 1, 60, 8, ' Rest Pause  '],
    ['tecnica salvata NULL e rimandata vuota', 2, 60, 8, ''],
    ['tecnica salvata NULL e rimandata di soli spazi', 3, 60, 8, '   '],
] as [$label, $i, $w, $reps, $tech]) {
    $id = $vs[$i]['id'];
    $updates = updatesOf($id);
    $attempts = rateAttempts($sv['id']);
    $r = fix($sv, $id, $w, $reps, $tech);
    check("$label: 200, nessuna scrittura e niente nel limite", $r[0] === 200 && updatesOf($id) === $updates && rateAttempts($sv['id']) === $attempts, $r[2]);
}
check('le serie sono ancora quelle salvate', setRow($vs[0]['id'])['reps'] === '05' && setRow($vs[0]['id'])['intensity_technique'] === '');
$id = $vs[0]['id'];
$updates = updatesOf($id);
$r = fix($sv, $id, 61, '05');
check('un peso diverso scrive una volta e normalizza le ripetizioni', $r[0] === 200 && updatesOf($id) === $updates + 1 && setRow($id)['reps'] === '5', $r[2]);

echo "Tonnellaggio mai sotto zero\n";
sql("UPDATE gym_user_gamification SET lifetime_volume_kg = 10 WHERE user_id = ?", [$a['id']]);
$r = fix($a, $w1, 0, 5);
check('si scende di più di quanto c\'è: 0', $r[0] === 200 && volume($a['id']) === 0.0 && isNum($r[1]['lifetime_volume_kg'] ?? null, 0.0), $r[2]);
sql("UPDATE gym_user_gamification SET lifetime_volume_kg = 1500 WHERE user_id = ?", [$a['id']]);
fix($a, $w1, 100, 5);

echo "Premi, livelli e traguardi non si ricalcolano nemmeno quando il tonnellaggio supera una soglia\n";
$before = untouched($a['id'], $workoutId);
$ach = rows("SELECT achievement_key FROM gym_achievements WHERE user_id = ? ORDER BY achievement_key", [$a['id']]);
$r = fix($a, $w1, 999.99, 250);
check('serie enorme: 200, tonnellaggio oltre le soglie di traguardo', $r[0] === 200 && volume($a['id']) > 150000, $r[2]);
check('nessun traguardo nuovo, nessun premio cambiato', untouched($a['id'], $workoutId) === $before && rows("SELECT achievement_key FROM gym_achievements WHERE user_id = ? ORDER BY achievement_key", [$a['id']]) === $ach);
sql("UPDATE gym_user_gamification SET lifetime_volume_kg = 1500 WHERE user_id = ?", [$a['id']]);
$r = fix($a, $w1, 1, 1);
check('serie piccola: il tonnellaggio scende sotto la soglia ma i traguardi restano', $r[0] === 200 && volume($a['id']) < 1500 && untouched($a['id'], $workoutId) === $before && rows("SELECT achievement_key FROM gym_achievements WHERE user_id = ? ORDER BY achievement_key", [$a['id']]) === $ach, $r[2]);
sql("UPDATE gym_user_gamification SET lifetime_volume_kg = 1500 WHERE user_id = ?", [$a['id']]);
fix($a, $w1, 100, 5);

echo "Nessun limite di tempo\n";
$old = newUser('csold');
sql("INSERT INTO gym_workout_history (user_id, date) VALUES (?, '2024-03-04 10:00:00')", [$old['id']]);
$oldWorkout = (int) $conn->lastInsertId();
sql("INSERT INTO gym_workout_sets (workout_history_id, exercise_id, set_number, weight, reps) VALUES (?, ?, 1, 32, '8')", [$oldWorkout, exerciseId(0)]);
$oldSet = (int) $conn->lastInsertId();
sql("INSERT INTO gym_user_gamification (user_id, lifetime_volume_kg) VALUES (?, 256) ON DUPLICATE KEY UPDATE lifetime_volume_kg = 256", [$old['id']]);
$r = fix($old, $oldSet, 34, 8);
check('allenamento del 2024: corretto da 32 a 34 kg', $r[0] === 200 && setRow($oldSet)['weight'] === '34.00', $r[2]);
check('tonnellaggio spostato di 2 × 8 = 16', volume($old['id']) === 272.0 && isNum($r[1]['lifetime_volume_kg'] ?? null, 272.0), $r[2]);
check('la data dell\'allenamento non cambia', scalar("SELECT date FROM gym_workout_history WHERE id = ?", [$oldWorkout]) === '2024-03-04 10:00:00');
$old2 = newUser('csold2');
$r = fix($old2, $oldSet, 35, 8);
check('lo stesso set di un altro utente: 404', $r[0] === 404 && setRow($oldSet)['weight'] === '34.00', $r[2]);

echo "Due correzioni contemporanee della stessa serie\n";
$race = newUser('csrace');
$rr = saveWorkout($race);
$raceSets = flatSets($race, (int) ($rr[1]['id'] ?? 0));
$rs = $raceSets[1]['id'];
for ($round = 1; $round <= 3; $round++) {
    $weight = 100 + 10 * $round;
    $volBefore = volume($race['id']);
    $setBefore = (float) setRow($rs)['weight'];
    $expected = $volBefore + ($weight - $setBefore) * 5;
    $res = parallelPost('/api/workout_history/update_set.php', array_fill(0, 3, ['set_id' => $rs, 'weight' => $weight, 'reps' => 5]), $race);
    check("giro $round: tre richieste uguali, tutte 200", count(array_filter($res, fn($x) => $x[0] === 200)) === 3, json_encode($res));
    check("giro $round: la differenza è contata una volta sola", abs(volume($race['id']) - $expected) < 0.001, 'atteso ' . $expected . ', ottenuto ' . volume($race['id']));
}
$volBefore = volume($race['id']);
$setBefore = (float) setRow($rs)['weight'];
$res = parallelPost('/api/workout_history/update_set.php', [['set_id' => $rs, 'weight' => 150, 'reps' => 5], ['set_id' => $rs, 'weight' => 160, 'reps' => 5]], $race);
$finalWeight = (float) setRow($rs)['weight'];
check('due correzioni diverse: vince l\'ultima e il tonnellaggio segue la serie', count(array_filter($res, fn($x) => $x[0] === 200)) === 2
    && abs(volume($race['id']) - ($volBefore + ($finalWeight - $setBefore) * 5)) < 0.001, json_encode($res) . " finale $finalWeight");

echo "Limite di frequenza\n";
$lim = newUser('cslim');
$rl2 = saveWorkout($lim, PORT_B);
$limSets = flatSets($lim, (int) ($rl2[1]['id'] ?? 0));
$ls = $limSets[1]['id'];
check('una richiesta rifiutata (400) non conta', fix($lim, $ls, 1000, 5, null, PORT_B)[0] === 400 && rateAttempts($lim['id']) === 0);
check('una serie non tua (404) non conta', fix($lim, 999999, 5, 5, null, PORT_B)[0] === 404 && rateAttempts($lim['id']) === 0);
check('1ª correzione: 200', fix($lim, $ls, 101, 5, null, PORT_B)[0] === 200);
check('correzione identica: 200 e non conta', fix($lim, $ls, 101, 5, null, PORT_B)[0] === 200 && rateAttempts($lim['id']) === 1);
check('2ª correzione: 200', fix($lim, $ls, 102, 5, null, PORT_B)[0] === 200);
check('3ª correzione: 200', fix($lim, $ls, 103, 5, null, PORT_B)[0] === 200);
$r = fix($lim, $ls, 104, 5, null, PORT_B);
check('4ª correzione: 429 rate_limited con Retry-After', $r[0] === 429 && ($r[1]['code'] ?? null) === 'rate_limited' && (bool) preg_grep('/^Retry-After: \d+/i', $r[3]), $r[2]);
check('la serie resta com\'era alla 3ª', setRow($ls)['weight'] === '103.00');
check('con il limite raggiunto una correzione identica risponde ancora 200', fix($lim, $ls, 103, 5, null, PORT_B)[0] === 200);
$other = newUser('cslim2');
$ro = saveWorkout($other, PORT_B);
$os = flatSets($other, (int) ($ro[1]['id'] ?? 0))[1]['id'];
check('altro utente: 200', fix($other, $os, 90, 5, null, PORT_B)[0] === 200);

echo "record_workout.php: set_ids (un id per ogni elemento di workout_records, null per quelli non salvati)\n";
$ids_user = newUser('csids');
$e1 = exerciseId(0);
$e2 = exerciseId(1);
// Il 2° elemento non ha exercise_id: non si salva e nell'elenco ha il suo posto, vuoto. Il 3° e il 4° sono di due esercizi
// diversi: l'abbinamento è per posizione, non per esercizio e numero
$records = [
    ['exercise_id' => $e1, 'set_number' => 1, 'weight' => 20, 'reps' => 10, 'is_warmup' => true],
    ['weight' => 5, 'reps' => 5, 'set_number' => 1],
    ['exercise_id' => $e2, 'set_number' => 1, 'weight' => 50, 'reps' => 8],
    ['exercise_id' => $e1, 'set_number' => 2, 'weight' => 100, 'reps' => 5, 'intensity_technique' => 'Drop set'],
];
$payload = ['workout_records' => $records, 'idempotency_key' => 'prova-set-ids-0001', 'start_time' => gmdate('Y-m-d\TH:i:s\Z', time() - 1800), 'duration_seconds' => 1500];
$r = api('POST', '/api/workout/record_workout.php', $ids_user, $payload);
check('1° invio: 201 con sets_saved 3', $r[0] === 201 && ($r[1]['sets_saved'] ?? null) === 3, $r[2]);
$set_ids = $r[1]['set_ids'] ?? null;
$idsWorkout = (int) ($r[1]['id'] ?? 0);
$dbIds = array_map('intval', array_column(rows("SELECT id FROM gym_workout_sets WHERE workout_history_id = ? ORDER BY id", [$idsWorkout]), 'id'));
check('set_ids: 4 voci, int per le serie salvate e null per quella senza exercise_id',
    is_array($set_ids) && count($set_ids) === 4 && is_int($set_ids[0]) && $set_ids[1] === null && is_int($set_ids[2]) && is_int($set_ids[3]), $r[2]);
check('gli id sono quelli delle tre righe salvate, nell\'ordine dell\'invio', $set_ids === [$dbIds[0], null, $dbIds[1], $dbIds[2]], json_encode($set_ids) . ' / ' . json_encode($dbIds));
$byId = [];
foreach (rows("SELECT id, exercise_id, set_number, weight, reps, is_warmup FROM gym_workout_sets WHERE workout_history_id = ?", [$idsWorkout]) as $row) $byId[(int) $row['id']] = $row;
check('ogni id è la serie di quell\'elemento (esercizio, numero, peso, riscaldamento)',
    (int) $byId[$set_ids[0]]['exercise_id'] === $e1 && (int) $byId[$set_ids[0]]['is_warmup'] === 1 && $byId[$set_ids[0]]['weight'] === '20.00'
    && (int) $byId[$set_ids[2]]['exercise_id'] === $e2 && $byId[$set_ids[2]]['weight'] === '50.00' && (int) $byId[$set_ids[2]]['set_number'] === 1
    && (int) $byId[$set_ids[3]]['exercise_id'] === $e1 && $byId[$set_ids[3]]['weight'] === '100.00' && (int) $byId[$set_ids[3]]['set_number'] === 2);
check('il resto della risposta è quello di sempre', !array_diff(['success', 'message', 'id', 'sets_saved', 'duration_seconds'], array_keys($r[1] ?? [])), $r[2]);

$r2 = api('POST', '/api/workout/record_workout.php', $ids_user, $payload);
check('reinvio con la stessa chiave: 200 already_saved con lo stesso id', $r2[0] === 200 && ($r2[1]['already_saved'] ?? null) === true && ($r2[1]['id'] ?? null) === $idsWorkout, $r2[2]);
check('reinvio: stessi set_ids del primo invio', is_array($set_ids) && ($r2[1]['set_ids'] ?? null) === $set_ids, $r2[2]);
check('reinvio: nessuna serie in più', count(rows("SELECT id FROM gym_workout_sets WHERE workout_history_id = ?", [$idsWorkout])) === 3);

$changed = $payload;
$changed['workout_records'] = array_slice($records, 0, 3);
$r3 = api('POST', '/api/workout/record_workout.php', $ids_user, $changed);
check('reinvio con un elenco diverso (una serie in meno): 200 già salvato, senza set_ids (non si indovina)', $r3[0] === 200 && ($r3[1]['already_saved'] ?? null) === true && !array_key_exists('set_ids', $r3[1] ?? []), $r3[2]);
$swapped = $payload;
$swapped['workout_records'][2]['exercise_id'] = $e1;
$r4 = api('POST', '/api/workout/record_workout.php', $ids_user, $swapped);
check('reinvio con un esercizio diverso nella stessa posizione: senza set_ids', $r4[0] === 200 && ($r4[1]['already_saved'] ?? null) === true && !array_key_exists('set_ids', $r4[1] ?? []), $r4[2]);

// Reinvio con valori diversi da quelli salvati (il riepilogo li ha corretti in locale prima di «Salva»): gli id non si danno, il
// client lascia le serie ferme. Lo stesso confronto di update_set.php per «serie identica»
$variant = function (callable $edit) use ($payload, $ids_user) {
    $p = $payload;
    $edit($p['workout_records']);
    return api('POST', '/api/workout/record_workout.php', $ids_user, $p);
};
$r = $variant(function (&$recs) { $recs[2]['weight'] = 51; });
check('reinvio con un peso diverso: già salvato, senza set_ids', $r[0] === 200 && ($r[1]['already_saved'] ?? null) === true && !array_key_exists('set_ids', $r[1] ?? []), $r[2]);
$r = $variant(function (&$recs) { $recs[3]['reps'] = 6; });
check('reinvio con ripetizioni diverse: senza set_ids', $r[0] === 200 && !array_key_exists('set_ids', $r[1] ?? []), $r[2]);
$r = $variant(function (&$recs) { $recs[3]['intensity_technique'] = 'Rest Pause'; });
check('reinvio con una tecnica diversa: senza set_ids', $r[0] === 200 && !array_key_exists('set_ids', $r[1] ?? []), $r[2]);
$r = $variant(function (&$recs) { unset($recs[3]['intensity_technique']); });
check('reinvio senza la tecnica salvata: senza set_ids', $r[0] === 200 && !array_key_exists('set_ids', $r[1] ?? []), $r[2]);
$r = $variant(function (&$recs) { $recs[0]['weight'] = 25; });
check('reinvio con un peso diverso nel riscaldamento: senza set_ids', $r[0] === 200 && !array_key_exists('set_ids', $r[1] ?? []), $r[2]);
$r = $variant(function (&$recs) {
    $recs[0]['intensity_technique'] = '';      // riscaldamento: nessuna tecnica
    $recs[2]['intensity_technique'] = '';      // "" contro NULL salvato
    $recs[2]['weight'] = 50.001;               // arrotonda a 50,00
    $recs[3]['reps'] = '5';                    // intero scritto come testo
    $recs[3]['weight'] = '100.0';
});
check('reinvio identico ma scritto in altra forma (testo, "" contro null, più decimali): set_ids come prima', $r[0] === 200 && ($r[1]['set_ids'] ?? null) === $set_ids, $r[2]);

// Lo stesso esercizio due volte con lo stesso set_number: gli id vanno per posizione
$twice_user = newUser('cstwice');
$twice = ['workout_records' => [
    ['exercise_id' => $e1, 'set_number' => 1, 'weight' => 50, 'reps' => 5],
    ['exercise_id' => $e1, 'set_number' => 1, 'weight' => 60, 'reps' => 5],
], 'idempotency_key' => 'prova-set-ids-0002'];
$t1 = api('POST', '/api/workout/record_workout.php', $twice_user, $twice);
$tids = $t1[1]['set_ids'] ?? null;
check('lo stesso esercizio due volte: 201 con due id diversi', $t1[0] === 201 && is_array($tids) && count($tids) === 2 && $tids[0] !== $tids[1], $t1[2]);
check('gli id seguono la posizione (50 poi 60)', is_array($tids) && setRow($tids[0])['weight'] === '50.00' && setRow($tids[1])['weight'] === '60.00');
$t2 = api('POST', '/api/workout/record_workout.php', $twice_user, $twice);
check('reinvio nello stesso ordine: gli stessi id', ($t2[1]['already_saved'] ?? null) === true && ($t2[1]['set_ids'] ?? null) === $tids, $t2[2]);
$swappedTwice = $twice;
$swappedTwice['workout_records'] = array_reverse($twice['workout_records']);
$t3 = api('POST', '/api/workout/record_workout.php', $twice_user, $swappedTwice);
check('reinvio in ordine inverso: senza set_ids (i pesi non coincidono)', ($t3[1]['already_saved'] ?? null) === true && !array_key_exists('set_ids', $t3[1] ?? []), $t3[2]);

// Il momento della serie (seconds_from_start) fa parte del confronto: due serie identiche si distinguono solo da lui
$moment_user = newUser('csmoment');
$moment = ['workout_records' => [
    ['exercise_id' => $e1, 'set_number' => 1, 'weight' => 50, 'reps' => 5, 'seconds_from_start' => 100],
    ['exercise_id' => $e1, 'set_number' => 1, 'weight' => 50, 'reps' => 5, 'seconds_from_start' => 200],
], 'idempotency_key' => 'prova-set-ids-0003'];
$m1 = api('POST', '/api/workout/record_workout.php', $moment_user, $moment);
$mids = $m1[1]['set_ids'] ?? null;
check('stesso esercizio, stesso numero e stessi valori, momenti diversi: 201 con due id', $m1[0] === 201 && is_array($mids) && count($mids) === 2 && $mids[0] !== $mids[1], $m1[2]);
check('gli id seguono la posizione (momento 100 poi 200)', is_array($mids) && (int) setRow($mids[0])['seconds_from_start'] === 100 && (int) setRow($mids[1])['seconds_from_start'] === 200);
$m2 = api('POST', '/api/workout/record_workout.php', $moment_user, $moment);
check('reinvio identico: gli stessi id', ($m2[1]['already_saved'] ?? null) === true && ($m2[1]['set_ids'] ?? null) === $mids, $m2[2]);
$moment_swapped = $moment;
$moment_swapped['workout_records'] = array_reverse($moment['workout_records']);
$m3 = api('POST', '/api/workout/record_workout.php', $moment_user, $moment_swapped);
check('reinvio in ordine inverso (stessi valori, momenti scambiati): senza set_ids', ($m3[1]['already_saved'] ?? null) === true && !array_key_exists('set_ids', $m3[1] ?? []), $m3[2]);
$moment_other = $moment;
$moment_other['workout_records'][1]['seconds_from_start'] = 250;
$m4 = api('POST', '/api/workout/record_workout.php', $moment_user, $moment_other);
check('reinvio con un momento diverso: senza set_ids', ($m4[1]['already_saved'] ?? null) === true && !array_key_exists('set_ids', $m4[1] ?? []), $m4[2]);
$moment_dropped = $moment;
unset($moment_dropped['workout_records'][1]['seconds_from_start']);
$m5 = api('POST', '/api/workout/record_workout.php', $moment_user, $moment_dropped);
check('reinvio senza il momento che era stato salvato: senza set_ids', ($m5[1]['already_saved'] ?? null) === true && !array_key_exists('set_ids', $m5[1] ?? []), $m5[2]);

// Un allenamento salvato senza momento, o con momenti che il salvataggio scarta (stringa, negativo, oltre un giorno, decimale),
// reinviato uguale riceve gli id: il confronto normalizza come il salvataggio
$nomoment_user = newUser('csnomoment');
$nomoment = ['workout_records' => [
    ['exercise_id' => $e1, 'set_number' => 1, 'weight' => 50, 'reps' => 5],
    ['exercise_id' => $e1, 'set_number' => 2, 'weight' => 50, 'reps' => 5, 'seconds_from_start' => '120'],
    ['exercise_id' => $e1, 'set_number' => 3, 'weight' => 50, 'reps' => 5, 'seconds_from_start' => -5],
    ['exercise_id' => $e1, 'set_number' => 4, 'weight' => 50, 'reps' => 5, 'seconds_from_start' => 86401],
    ['exercise_id' => $e1, 'set_number' => 5, 'weight' => 50, 'reps' => 5, 'seconds_from_start' => 12.5],
    ['exercise_id' => $e1, 'set_number' => 6, 'weight' => 50, 'reps' => 5, 'seconds_from_start' => 86400],
    ['exercise_id' => $e1, 'set_number' => 7, 'weight' => 50, 'reps' => 5, 'seconds_from_start' => 0],
], 'idempotency_key' => 'prova-set-ids-0004'];
$n1 = api('POST', '/api/workout/record_workout.php', $nomoment_user, $nomoment);
$nids = $n1[1]['set_ids'] ?? null;
check('momenti assenti o scartati dal salvataggio: 201 con sette id', $n1[0] === 201 && is_array($nids) && count($nids) === 7, $n1[2]);
check('salvati NULL, NULL, NULL, NULL, NULL, 86400, 0', is_array($nids) && array_map(fn ($id) => setRow($id)['seconds_from_start'] === null ? null : (int) setRow($id)['seconds_from_start'], $nids) === [null, null, null, null, null, 86400, 0]);
$n2 = api('POST', '/api/workout/record_workout.php', $nomoment_user, $nomoment);
check('reinvio identico: gli stessi id', ($n2[1]['already_saved'] ?? null) === true && ($n2[1]['set_ids'] ?? null) === $nids, $n2[2]);
$nomoment_clean = $nomoment;
foreach ([1, 2, 3, 4] as $i) unset($nomoment_clean['workout_records'][$i]['seconds_from_start']);
$n3 = api('POST', '/api/workout/record_workout.php', $nomoment_user, $nomoment_clean);
check('reinvio senza i momenti che il salvataggio aveva scartato: gli stessi id', ($n3[1]['set_ids'] ?? null) === $nids, $n3[2]);

// Kg con più di due decimali: il salvataggio li lascia arrotondare a MySQL (decimal(5,2)), il confronto del reinvio li arrotonda
// in PHP. Se i due arrotondamenti divergono per qualche valore, il reinvio identico perde gli id (direzione sicura)
$dec_user = newUser('csdecimals');
$dec_weights = [60.125, 60.135, 32.005, 60.115, 0.005, 99.995, 100.015, 1.005, 2.675, 0.125, 0.135];
$dec_records = [];
foreach ($dec_weights as $i => $w) $dec_records[] = ['exercise_id' => $e1, 'set_number' => $i + 1, 'weight' => $w, 'reps' => 5];
$dec = ['workout_records' => $dec_records, 'idempotency_key' => 'prova-set-ids-0005'];
$d1 = api('POST', '/api/workout/record_workout.php', $dec_user, $dec);
$dids = $d1[1]['set_ids'] ?? null;
check('kg con più di due decimali: 201 con un id per serie', $d1[0] === 201 && is_array($dids) && count($dids) === count($dec_weights), $d1[2]);
check('i kg sono salvati arrotondati da MySQL (60.125 -> 60.13, 60.135 -> 60.14, 32.005 -> 32.01)', is_array($dids) && setRow($dids[0])['weight'] === '60.13' && setRow($dids[1])['weight'] === '60.14' && setRow($dids[2])['weight'] === '32.01');
$d2 = api('POST', '/api/workout/record_workout.php', $dec_user, $dec);
check('reinvio identico con più decimali: gli stessi id', ($d2[1]['already_saved'] ?? null) === true && ($d2[1]['set_ids'] ?? null) === $dids, $d2[2]);

$r5 = fix($ids_user, $set_ids[2], 55, 8);
check('update_set.php con set_ids[2] corregge la serie dell\'esercizio 2 e nessun\'altra', $r5[0] === 200 && setRow($set_ids[2])['weight'] === '55.00'
    && setRow($set_ids[0])['weight'] === '20.00' && setRow($set_ids[3])['weight'] === '100.00', $r5[2]);
$r6 = fix($ids_user, $r2[1]['set_ids'][3], 105, 5, 'Drop set');
check('con un id dal reinvio: corregge la serie giusta', $r6[0] === 200 && setRow($set_ids[3])['weight'] === '105.00' && setRow($set_ids[2])['weight'] === '55.00', $r6[2]);

$legacy = api('POST', '/api/workout/record_workout.php', $ids_user, ['workout_records' => [['exercise_id' => $e1, 'weight' => 40, 'reps' => 5, 'set_number' => 1]]]);
check('senza idempotency_key: 201 con set_ids di una voce', $legacy[0] === 201 && is_array($legacy[1]['set_ids'] ?? null) && count($legacy[1]['set_ids']) === 1 && is_int($legacy[1]['set_ids'][0]), $legacy[2]);

echo "Il salvataggio di record_workout.php non è cambiato\n";
$r = api('POST', '/api/workout/record_workout.php', $a, ['workout_records' => [['exercise_id' => exerciseId(0), 'weight' => 1000, 'reps' => 5, 'set_number' => 1]]]);
check('peso 1000: 400 con il messaggio di sempre', $r[0] === 400 && ($r[1]['message'] ?? '') === 'Peso non valido: usa un valore tra 0 e 999,99 kg.' && !array_key_exists('code', $r[1] ?? []), $r[2]);
$r = api('POST', '/api/workout/record_workout.php', $a, ['workout_records' => [['exercise_id' => exerciseId(0), 'weight' => 10, 'reps' => 251, 'set_number' => 1]]]);
check('ripetizioni 251: 400 con il messaggio di sempre', $r[0] === 400 && ($r[1]['message'] ?? '') === 'Ripetizioni non valide: usa un numero intero tra 1 e 250.', $r[2]);

finishTest();
