<?php
// Regole pure dei dischi (backend/lib/plate_rules.php): cosa è ammesso in plate_setup e in exercise_bars.
// Nessun database. Si lancia con tests/plate_rules.sh. Esce con 1 se un controllo fallisce.

require_once __DIR__ . '/../backend/lib/plate_rules.php';

$fails = 0;
$checks = 0;
function check($desc, $expected, $got)
{
    global $fails, $checks;
    $checks++;
    if ($expected === $got) {
        echo "  \033[32m✓\033[0m $desc\n";
    } else {
        $fails++;
        echo "  \033[31m✗\033[0m $desc\n";
        echo '      atteso:   ' . var_export($expected, true) . "\n";
        echo '      ottenuto: ' . var_export($got, true) . "\n";
    }
}

echo "plate_setup valido\n";
$full = array(
    'kg' => array('plates' => array(25, 20, 15, 10, 5, 2.5, 1.25), 'bars' => array('ez' => 12, 'c1' => 8)),
    'lb' => array('plates' => array(45, 35, 25, 10, 5, 2.5), 'bars' => array()),
    'custom' => array(array('id' => 'c1', 'name' => 'Bilanciere di casa')),
);
check('l\'esempio completo si salva senza i bars vuoti (bars in ordine alfabetico)', array(
    'kg' => array('plates' => array(25, 20, 15, 10, 5, 2.5, 1.25), 'bars' => array('c1' => 8, 'ez' => 12)),
    'lb' => array('plates' => array(45, 35, 25, 10, 5, 2.5)),
    'custom' => $full['custom'],
), plate_setup_valid($full));
check('niente differenze (array vuoto): null', null, plate_setup_valid(array()));
check('unità vuote e custom vuoto: null', null, plate_setup_valid(array('kg' => array(), 'lb' => array('bars' => array()), 'custom' => array())));
check('solo i dischi di un\'unità', array('kg' => array('plates' => array(20, 10))), plate_setup_valid(array('kg' => array('plates' => array(20, 10)))));
check('i dischi si salvano in ordine decrescente', array('kg' => array('plates' => array(25, 20, 2.5, 0.5))),
    plate_setup_valid(array('kg' => array('plates' => array(0.5, 25, 2.5, 20)))));
check('dischi come float interi (20.0): salvati come interi', array('kg' => array('plates' => array(20, 10))),
    plate_setup_valid(array('kg' => array('plates' => array(20.0, 10.0)))));
check('un solo disco basta', array('lb' => array('plates' => array(2.5))), plate_setup_valid(array('lb' => array('plates' => array(2.5)))));
check('tutti i dischi kg ammessi', array('kg' => array('plates' => array(25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5))),
    plate_setup_valid(array('kg' => array('plates' => array(0.5, 1, 1.25, 2, 2.5, 5, 10, 15, 20, 25)))));
check('tutti i dischi lb ammessi', array('lb' => array('plates' => array(55, 45, 35, 25, 10, 5, 2.5, 1.25))),
    plate_setup_valid(array('lb' => array('plates' => array(1.25, 2.5, 5, 10, 25, 35, 45, 55)))));
check('peso di un bilanciere del catalogo', array('kg' => array('bars' => array('ez' => 12.5))),
    plate_setup_valid(array('kg' => array('bars' => array('ez' => 12.5)))));
check('tutte le chiavi del catalogo tranne none', array('kg' => array('bars' => array('ez' => 10, 'olympic' => 20, 'olympic_light' => 15, 'smith' => 15, 'trap' => 25))),
    plate_setup_valid(array('kg' => array('bars' => array('olympic' => 20, 'olympic_light' => 15, 'ez' => 10, 'trap' => 25, 'smith' => 15)))));
check('limiti del peso kg: 0,25 e 50', array('kg' => array('bars' => array('ez' => 0.25, 'trap' => 50))),
    plate_setup_valid(array('kg' => array('bars' => array('ez' => 0.25, 'trap' => 50)))));
check('limiti del peso lb: 0,25 e 110', array('lb' => array('bars' => array('ez' => 0.25, 'trap' => 110))),
    plate_setup_valid(array('lb' => array('bars' => array('ez' => 0.25, 'trap' => 110)))));
check('un bilanciere personalizzato con il peso in una sola unità',
    array('lb' => array('bars' => array('c2' => 30)), 'custom' => array(array('id' => 'c2', 'name' => 'X'))),
    plate_setup_valid(array('lb' => array('bars' => array('c2' => 30)), 'custom' => array(array('id' => 'c2', 'name' => 'X')))));
check('il nome si taglia agli spazi', array('kg' => array('bars' => array('c1' => 8)), 'custom' => array(array('id' => 'c1', 'name' => 'Casa'))),
    plate_setup_valid(array('kg' => array('bars' => array('c1' => 8)), 'custom' => array(array('id' => 'c1', 'name' => '  Casa ')))));
check('nome di 30 caratteri (multibyte)', array('kg' => array('bars' => array('c1' => 8)), 'custom' => array(array('id' => 'c1', 'name' => str_repeat('è', 30)))),
    plate_setup_valid(array('kg' => array('bars' => array('c1' => 8)), 'custom' => array(array('id' => 'c1', 'name' => str_repeat('è', 30))))));
$named = function ($name) { return array('kg' => array('bars' => array('c1' => 8)), 'custom' => array(array('id' => 'c1', 'name' => $name))); };
check('il nome si taglia anche dagli spazi Unicode (non separabile, ideografico, 2028)', $named('Casa'),
    plate_setup_valid($named("\u{00A0}\u{3000}Casa\u{2028}\u{00A0}")));
check('nome con accenti, emoji e spazi interni', $named('Bilanciere è più 🏋 di casa'), plate_setup_valid($named(' Bilanciere è più 🏋 di casa ')));
check('nome con emoji composta con joiner (uomo)', $named("Bilanciere \u{1F3CB}\u{FE0F}\u{200D}\u{2642}\u{FE0F}"),
    plate_setup_valid($named("Bilanciere \u{1F3CB}\u{FE0F}\u{200D}\u{2642}\u{FE0F}")));
check('nome di sola emoji composta (donna)', $named("\u{1F3CB}\u{FE0F}\u{200D}\u{2640}\u{FE0F}"),
    plate_setup_valid($named("\u{1F3CB}\u{FE0F}\u{200D}\u{2640}\u{FE0F}")));
check('nome con emoji famiglia', $named("\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}"),
    plate_setup_valid($named("\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}")));
check('nome con carattere di uso privato e carattere non assegnato', $named("Ca\u{E000}sa\u{0378}"),
    plate_setup_valid($named("Ca\u{E000}sa\u{0378}")));
$four = array();
$bars = array();
foreach (array(1, 2, 3, 4) as $i) { $four[] = array('id' => "c$i", 'name' => "B$i"); $bars["c$i"] = 5 + $i; }
check('quattro bilancieri personalizzati', array('kg' => array('bars' => $bars), 'custom' => $four),
    plate_setup_valid(array('kg' => array('bars' => $bars), 'custom' => $four)));

echo "plate_setup non valido\n";
$bad = array(
    'non è un array (stringa)' => 'x',
    'non è un array (numero)' => 5,
    'è un elenco' => array(array('kg' => array())),
    'chiave sconosciuta in alto' => array('st' => array('plates' => array(5))),
    'chiave sconosciuta nell\'unità' => array('kg' => array('plates' => array(5), 'extra' => 1)),
    'unità non array' => array('kg' => 'x'),
    'plates vuoto' => array('kg' => array('plates' => array())),
    'plates non array' => array('kg' => array('plates' => 20)),
    'disco non ammesso (kg)' => array('kg' => array('plates' => array(20, 7))),
    'disco lb in kg (45)' => array('kg' => array('plates' => array(45))),
    'disco kg in lb (20)' => array('lb' => array('plates' => array(20))),
    'disco 2 in lb' => array('lb' => array('plates' => array(2))),
    'doppione' => array('kg' => array('plates' => array(20, 20))),
    'doppione 20 e 20.0' => array('kg' => array('plates' => array(20, 20.0))),
    'disco stringa' => array('kg' => array('plates' => array('20'))),
    'disco booleano' => array('kg' => array('plates' => array(true))),
    'disco null' => array('kg' => array('plates' => array(null))),
    'plates non è un elenco' => array('kg' => array('plates' => array('a' => 20))),
    'bars non array' => array('kg' => array('bars' => 12)),
    'bilanciere none' => array('kg' => array('bars' => array('none' => 5))),
    'bilanciere sconosciuto' => array('kg' => array('bars' => array('barra' => 5))),
    'bilanciere personalizzato senza custom' => array('kg' => array('bars' => array('c1' => 5))),
    'peso sotto il minimo' => array('kg' => array('bars' => array('ez' => 0))),
    'peso 0,2' => array('kg' => array('bars' => array('ez' => 0.2))),
    'peso kg sopra 50' => array('kg' => array('bars' => array('ez' => 50.25))),
    'peso lb sopra 110' => array('lb' => array('bars' => array('ez' => 110.25))),
    'peso non a passi di 0,25' => array('kg' => array('bars' => array('ez' => 12.3))),
    'peso stringa' => array('kg' => array('bars' => array('ez' => '12'))),
    'peso negativo' => array('kg' => array('bars' => array('ez' => -5))),
    'peso booleano' => array('kg' => array('bars' => array('ez' => true))),
    'custom non array' => array('custom' => 'x'),
    'custom non è un elenco' => array('custom' => array('c1' => array('id' => 'c1', 'name' => 'A')), 'kg' => array('bars' => array('c1' => 5))),
    'custom: elemento non array' => array('custom' => array('c1')),
    'custom: id che non è c + numero' => array('custom' => array(array('id' => 'x1', 'name' => 'A')), 'kg' => array('bars' => array('x1' => 5))),
    'custom: id c senza numero' => array('custom' => array(array('id' => 'c', 'name' => 'A')), 'kg' => array('bars' => array('c' => 5))),
    'custom: id c0x' => array('custom' => array(array('id' => 'c01', 'name' => 'A')), 'kg' => array('bars' => array('c01' => 5))),
    'custom: id non stringa' => array('custom' => array(array('id' => 1, 'name' => 'A'))),
    'custom: id mancante' => array('custom' => array(array('name' => 'A'))),
    'custom: id duplicato' => array('custom' => array(array('id' => 'c1', 'name' => 'A'), array('id' => 'c1', 'name' => 'B')), 'kg' => array('bars' => array('c1' => 5))),
    'custom: nome mancante' => array('custom' => array(array('id' => 'c1')), 'kg' => array('bars' => array('c1' => 5))),
    'custom: nome vuoto' => array('custom' => array(array('id' => 'c1', 'name' => '')), 'kg' => array('bars' => array('c1' => 5))),
    'custom: nome di soli spazi' => array('custom' => array(array('id' => 'c1', 'name' => '   ')), 'kg' => array('bars' => array('c1' => 5))),
    'custom: nome di soli spazi non separabili' => array('custom' => array(array('id' => 'c1', 'name' => "\u{00A0}\u{00A0}")), 'kg' => array('bars' => array('c1' => 5))),
    'custom: nome di soli caratteri a larghezza zero' => array('custom' => array(array('id' => 'c1', 'name' => "\u{200B}\u{200B}")), 'kg' => array('bars' => array('c1' => 5))),
    'custom: carattere a larghezza zero dentro il nome' => array('custom' => array(array('id' => 'c1', 'name' => "Ca\u{200B}sa")), 'kg' => array('bars' => array('c1' => 5))),
    'custom: byte nullo nel nome' => array('custom' => array(array('id' => 'c1', 'name' => "Ca\u{0000}sa")), 'kg' => array('bars' => array('c1' => 5))),
    'custom: a capo nel nome' => array('custom' => array(array('id' => 'c1', 'name' => "Ca\nsa")), 'kg' => array('bars' => array('c1' => 5))),
    'custom: a capo in coda al nome' => array('custom' => array(array('id' => 'c1', 'name' => "Casa\n")), 'kg' => array('bars' => array('c1' => 5))),
    'custom: campanella nel nome' => array('custom' => array(array('id' => 'c1', 'name' => "Ca\u{0007}sa")), 'kg' => array('bars' => array('c1' => 5))),
    'custom: inversione del testo nel nome' => array('custom' => array(array('id' => 'c1', 'name' => "Ca\u{202E}sa")), 'kg' => array('bars' => array('c1' => 5))),
    'custom: separatore di riga (2028) dentro il nome' => array('custom' => array(array('id' => 'c1', 'name' => "Ca\u{2028}sa")), 'kg' => array('bars' => array('c1' => 5))),
    'custom: separatore di paragrafo (2029) dentro il nome' => array('custom' => array(array('id' => 'c1', 'name' => "Ca\u{2029}sa")), 'kg' => array('bars' => array('c1' => 5))),
    'custom: nome di soli joiner' => array('custom' => array(array('id' => 'c1', 'name' => "\u{200D}\u{200D}")), 'kg' => array('bars' => array('c1' => 5))),
    'custom: nome di soli segni combinanti' => array('custom' => array(array('id' => 'c1', 'name' => "\u{0301}\u{0301}")), 'kg' => array('bars' => array('c1' => 5))),
    'custom: UTF-8 non valido nel nome' => array('custom' => array(array('id' => 'c1', 'name' => "Ca\xC3sa")), 'kg' => array('bars' => array('c1' => 5))),
    'custom: nome di 31 caratteri' => array('custom' => array(array('id' => 'c1', 'name' => str_repeat('a', 31))), 'kg' => array('bars' => array('c1' => 5))),
    'custom: nome non stringa' => array('custom' => array(array('id' => 'c1', 'name' => 5)), 'kg' => array('bars' => array('c1' => 5))),
    'custom: chiave in più' => array('custom' => array(array('id' => 'c1', 'name' => 'A', 'kg' => 5)), 'kg' => array('bars' => array('c1' => 5))),
    'custom: senza peso in nessuna unità' => array('custom' => array(array('id' => 'c1', 'name' => 'A'))),
    'custom: cinque bilancieri' => array('custom' => array(
        array('id' => 'c1', 'name' => 'A'), array('id' => 'c2', 'name' => 'B'), array('id' => 'c3', 'name' => 'C'),
        array('id' => 'c4', 'name' => 'D'), array('id' => 'c5', 'name' => 'E')),
        'kg' => array('bars' => array('c1' => 5, 'c2' => 5, 'c3' => 5, 'c4' => 5, 'c5' => 5))),
);
foreach ($bad as $label => $value) {
    check("rifiutato: $label", false, plate_setup_valid($value));
}

echo "plate_setup letto dal database (plate_setup_stored)\n";
check('NULL', null, plate_setup_stored(null));
check('JSON rotto', null, plate_setup_stored('{non json'));
check('valore non valido', null, plate_setup_stored('{"kg": {"plates": [7]}}'));
check('MySQL riordina le chiavi: si rimettono in ordine', array('plates' => array(25, 20, 15, 10, 5, 2.5, 1.25), 'bars' => array('c1' => 8, 'ez' => 12)),
    plate_setup_stored('{"custom": [{"id": "c1", "name": "Bilanciere di casa"}], "kg": {"bars": {"ez": 12, "c1": 8}, "plates": [25, 20, 15, 10, 5, 2.5, 1.25]}}')['kg']);
check('chiavi nell\'ordine kg, lb, custom', array('kg', 'lb', 'custom'), array_keys(plate_setup_stored('{"custom": [{"id": "c1", "name": "A"}], "lb": {"bars": {"ez": 25}}, "kg": {"bars": {"c1": 8}}}')));

echo "Bilanciere esistente (plate_bar_exists)\n";
$setup = array('kg' => array('bars' => array('c3' => 8)), 'custom' => array(array('id' => 'c3', 'name' => 'Casa')));
foreach (array('olympic', 'olympic_light', 'ez', 'trap', 'smith', 'none') as $key) {
    check("catalogo senza plate_setup: $key", true, plate_bar_exists($key, null));
}
check('custom nel plate_setup', true, plate_bar_exists('c3', $setup));
check('custom assente', false, plate_bar_exists('c1', $setup));
check('custom senza plate_setup', false, plate_bar_exists('c1', null));
check('catalogo con plate_setup', true, plate_bar_exists('ez', $setup));
check('chiave sconosciuta', false, plate_bar_exists('barra', $setup));
check('stringa vuota', false, plate_bar_exists('', $setup));

echo "Pulizia di exercise_bars quando cambia plate_setup (plate_bars_prune)\n";
$map = array(10 => 'ez', 11 => 'c1', 12 => 'c2', 13 => 'none');
check('senza plate_setup restano solo le chiavi del catalogo', array(10 => 'ez', 13 => 'none'), plate_bars_prune($map, null));
check('restano i custom ancora presenti', array(10 => 'ez', 12 => 'c2', 13 => 'none'),
    plate_bars_prune($map, array('kg' => array('bars' => array('c2' => 8)), 'custom' => array(array('id' => 'c2', 'name' => 'X')))));
check('mappa vuota', array(), plate_bars_prune(array(), null));

echo "Scelte dei bilancieri dal salvataggio (exercise_bars_apply)\n";
$current = array(10 => 'ez', 11 => 'c3');
check('una voce valida si aggiunge', array(10 => 'ez', 11 => 'c3', 12 => 'trap'), exercise_bars_apply($current, array('12' => 'trap'), array(12), $setup));
check('una voce valida sostituisce la vecchia, le altre restano', array(10 => 'smith', 11 => 'c3'), exercise_bars_apply($current, array('10' => 'smith'), array(10, 12), $setup));
check('custom esistente', array(10 => 'c3', 11 => 'c3'), exercise_bars_apply($current, array('10' => 'c3'), array(10), $setup));
check('esercizio non tra quelli salvati: ignorato', $current, exercise_bars_apply($current, array('99' => 'ez'), array(10), $setup));
check('bilanciere inesistente: ignorato', $current, exercise_bars_apply($current, array('10' => 'barra'), array(10), $setup));
check('custom non esistente: ignorato', $current, exercise_bars_apply($current, array('10' => 'c1'), array(10), $setup));
check('una voce buona e una cattiva: si applica la buona', array(10 => 'ez', 11 => 'c3', 12 => 'ez'),
    exercise_bars_apply($current, array('12' => 'ez', '10' => 'barra', '99' => 'ez'), array(10, 12), $setup));
check('bilanciere non stringa: ignorato', $current, exercise_bars_apply($current, array('10' => 5), array(10), $setup));
check('bilanciere array: ignorato', $current, exercise_bars_apply($current, array('10' => array('ez')), array(10), $setup));
check('chiave dell\'esercizio non numerica: ignorata', $current, exercise_bars_apply($current, array('abc' => 'ez'), array(10), $setup));
check('campo di tipo sbagliato (stringa)', $current, exercise_bars_apply($current, 'ez', array(10), $setup));
check('campo di tipo sbagliato (numero)', $current, exercise_bars_apply($current, 5, array(10), $setup));
check('campo null', $current, exercise_bars_apply($current, null, array(10), $setup));
check('campo vuoto', $current, exercise_bars_apply($current, array(), array(10), $setup));
check('partendo da una mappa vuota', array(10 => 'ez'), exercise_bars_apply(array(), array('10' => 'ez'), array(10), null));

echo "Mappa letta dal database (exercise_bars_stored)\n";
check('NULL: mappa vuota', array(), exercise_bars_stored(null));
check('JSON rotto: mappa vuota', array(), exercise_bars_stored('{non json'));
check('non è un oggetto: mappa vuota', array(), exercise_bars_stored('"ez"'));
check('mappa valida', array(123 => 'ez', 456 => 'c1'), exercise_bars_stored('{"123": "ez", "456": "c1"}'));
check('voci non valide scartate', array(123 => 'ez'), exercise_bars_stored('{"123": "ez", "x": "ez", "5": 7}'));

echo "\n$checks controlli, $fails falliti\n";
exit($fails ? 1 : 0);
