<?php
// Regole dei dischi (funzioni pure, provate da tests/plate_rules_test.php): cosa è ammesso in plate_setup e in
// exercise_bars. Il server non calcola i dischi e non conosce i valori predefiniti (dischi attivi all'inizio, pesi
// dei bilancieri): stanno solo nel client.
require_once __DIR__ . '/id_rules.php';

// Dischi ammessi per unità
const PLATES_BY_UNIT = array(
    'kg' => array(25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5),
    'lb' => array(55, 45, 35, 25, 10, 5, 2.5, 1.25),
);
// Bilancieri del catalogo; di «none» non si cambia il peso (è 0)
const PLATE_BARS = array('olympic', 'olympic_light', 'ez', 'trap', 'smith', 'none');
// Peso massimo di un bilanciere per unità (minimo 0,25, a passi di 0,25)
const PLATE_BAR_MAX = array('kg' => 50, 'lb' => 110);
const PLATE_CUSTOM_MAX = 4;
const PLATE_NAME_MAX = 30;

function plate_is_number($value): bool {
    return is_int($value) || is_float($value);
}

// 20.0 si salva come 20, 2.5 resta 2.5
function plate_number($value) {
    return $value == (int) $value ? (int) $value : (float) $value;
}

// Bilancieri personalizzati ($value: elenco di {id, name}): id => nome pulito, oppure false
function plate_custom_valid($value) {
    if (!is_array($value) || !array_is_list($value) || count($value) > PLATE_CUSTOM_MAX) return false;
    $names = array();
    foreach ($value as $item) {
        if (!is_array($item) || (array_keys($item) !== array('id', 'name') && array_keys($item) !== array('name', 'id'))
            || !is_string($item['id']) || preg_match('/^c[1-9][0-9]{0,5}$/D', $item['id']) !== 1 || isset($names[$item['id']])
            || !is_string($item['name'])) {
            return false;
        }
        // Spazi Unicode in testa e in coda tolti (trim() toglie solo quelli ASCII). Rifiutati: caratteri di controllo,
        // separatori di riga e di paragrafo, caratteri di formato (larghezza zero, inversione del testo...) tranne il
        // joiner U+200D delle emoji composte. Serve almeno un carattere visibile (non spazio, controllo, formato né segno
        // combinante). Non si guardano i non assegnati né quelli di uso privato: dipenderebbero dalla versione di PCRE.
        // preg_* dà null/false se non è UTF-8 valido
        $name = preg_replace('/^\p{Z}+|\p{Z}+$/u', '', $item['name']);
        if (!is_string($name) || preg_match('/[\p{Cc}\p{Zl}\p{Zp}]|(?!\x{200D})\p{Cf}/u', $name) !== 0
            || preg_match('/[^\p{Z}\p{Cc}\p{Cf}\p{M}]/u', $name) !== 1
            || mb_strlen($name, 'UTF-8') < 1 || mb_strlen($name, 'UTF-8') > PLATE_NAME_MAX) {
            return false;
        }
        $names[$item['id']] = $name;
    }
    return $names;
}

// Dischi e pesi dei bilancieri di un'unità: la versione pulita (anche vuota), oppure false
function plate_unit_valid($part, string $unit, array $custom_names) {
    if (!is_array($part) || array_diff_key($part, array('plates' => 1, 'bars' => 1))) return false;
    $clean = array();
    if (array_key_exists('plates', $part)) {
        $plates = $part['plates'];
        if (!is_array($plates) || empty($plates) || !array_is_list($plates)) return false;
        $seen = array();
        foreach ($plates as $plate) {
            if (!plate_is_number($plate) || !in_array($plate, PLATES_BY_UNIT[$unit]) || isset($seen[(string) (float) $plate])) return false;
            $seen[(string) (float) $plate] = (float) $plate;
        }
        rsort($seen);
        $clean['plates'] = array_map('plate_number', $seen);
    }
    if (array_key_exists('bars', $part)) {
        $bars = $part['bars'];
        if (!is_array($bars)) return false;
        ksort($bars);
        foreach ($bars as $key => $weight) {
            if (!is_string($key) || !(in_array($key, PLATE_BARS, true) && $key !== 'none' || isset($custom_names[$key]))
                || !plate_is_number($weight) || $weight < 0.25 || $weight > PLATE_BAR_MAX[$unit] || fmod((float) $weight, 0.25) != 0) {
                return false;
            }
            $clean['bars'][$key] = plate_number($weight);
        }
    }
    return $clean;
}

// plate_setup da salvare: {kg: {plates, bars}, lb: {plates, bars}, custom: [{id, name}]}, ogni parte facoltativa, si
// salvano solo le differenze dai predefiniti. Ritorna la versione pulita, null se non contiene nessuna differenza
// (si salva NULL), o false se qualcosa non va. $value è un array (JSON decodificato come array).
function plate_setup_valid($value) {
    if (!is_array($value) || (!empty($value) && array_is_list($value)) || array_diff_key($value, array('kg' => 1, 'lb' => 1, 'custom' => 1))) {
        return false;
    }
    $custom = plate_custom_valid($value['custom'] ?? array());
    if ($custom === false) return false;
    $clean = array();
    $weighted = array();
    foreach (array('kg', 'lb') as $unit) {
        if (!array_key_exists($unit, $value)) continue;
        $part = plate_unit_valid($value[$unit], $unit, $custom);
        if ($part === false) return false;
        if (!empty($part)) $clean[$unit] = $part;
        foreach (array_keys($part['bars'] ?? array()) as $key) $weighted[$key] = true;
    }
    foreach (array_keys($custom) as $id) {
        if (!isset($weighted[$id])) return false;
    }
    if (!empty($custom)) {
        $clean['custom'] = array();
        foreach ($custom as $id => $name) $clean['custom'][] = array('id' => $id, 'name' => $name);
    }
    return empty($clean) ? null : $clean;
}

// plate_setup letto dal database (testo JSON o NULL): l'array, oppure null se manca o non è valido
function plate_setup_stored(?string $json): ?array {
    if ($json === null) return null;
    $setup = plate_setup_valid(json_decode($json, true));
    return $setup === false ? null : $setup;
}

// Il bilanciere $key esiste per chi ha questo plate_setup (già validato): è del catalogo o è tra i suoi personalizzati
function plate_bar_exists(string $key, ?array $setup): bool {
    if (in_array($key, PLATE_BARS, true)) return true;
    foreach ($setup['custom'] ?? array() as $custom) {
        if ($custom['id'] === $key) return true;
    }
    return false;
}

// exercise_bars senza le voci che puntano a un bilanciere che non esiste più per questo plate_setup
function plate_bars_prune(array $bars, ?array $setup): array {
    return array_filter($bars, function ($key) use ($setup) { return plate_bar_exists($key, $setup); });
}

// exercise_bars letto dal database (testo JSON o NULL): id esercizio => chiave del bilanciere; le voci non valide si scartano
function exercise_bars_stored(?string $json): array {
    $decoded = $json === null ? null : json_decode($json, true);
    if (!is_array($decoded)) return array();
    return array_filter($decoded, function ($bar, $key) { return is_int($key) && $key >= 1 && is_string($bar); }, ARRAY_FILTER_USE_BOTH);
}

// exercise_bars dopo un salvataggio: a $current si aggiungono le voci di $sent (id esercizio => chiave, come le manda il
// client) il cui esercizio è tra $exercise_ids (quelli delle serie salvate) e il cui bilanciere esiste per $setup.
// Il resto si ignora in silenzio, anche un $sent che non è una mappa.
function exercise_bars_apply(array $current, $sent, array $exercise_ids, ?array $setup): array {
    if (!is_array($sent)) return $current;
    foreach ($sent as $exercise => $bar) {
        $id = parse_positive_id($exercise);
        if ($id !== null && in_array($id, $exercise_ids, true) && is_string($bar) && plate_bar_exists($bar, $setup)) {
            $current[$id] = $bar;
        }
    }
    return $current;
}
