<?php
// Regola dei nomi scelti dall'utente (nome di un bilanciere personalizzato, nome di un giorno rinominato): funzione
// pura, provata dai test di chi la usa (tests/plate_rules.sh, tests/rename_day.sh).

// Controlla e ripulisce un nome. Ritorna [nome pulito, null] se va bene, [null, problema] altrimenti, con problema:
//   'empty'  non è di testo, o non ha niente di visibile (vuoto, soli spazi, soli caratteri di larghezza zero o di controllo)
//   'chars'  ha qualcosa di visibile ma anche caratteri non ammessi
//   'long'   ha più di $max caratteri (contati come caratteri, non come byte)
// Spazi Unicode in testa e in coda tolti (trim() toglie solo quelli ASCII). Rifiutati: caratteri di controllo
// (anche tabulazione e a capo), separatori di riga e di paragrafo, caratteri di formato (larghezza zero, inversione
// del testo...) tranne il joiner U+200D delle emoji composte. Serve almeno un carattere visibile (non spazio,
// controllo, formato né segno combinante). Non si guardano i non assegnati né quelli di uso privato: dipenderebbero
// dalla versione di PCRE. preg_* dà null/false se il testo non è UTF-8 valido o è troppo grande da analizzare
// (limite di backtracking): il nome viene rifiutato comunque, come 'empty' se a fallire è la pulizia o la ricerca di
// un carattere visibile, come 'chars' se a fallire è il controllo dei caratteri non ammessi.
function user_name_check($value, int $max): array
{
    if (!is_string($value)) {
        return array(null, 'empty');
    }
    $name = preg_replace('/^\p{Z}+|\p{Z}+$/u', '', $value);
    if (!is_string($name) || preg_match('/[^\p{Z}\p{Cc}\p{Cf}\p{M}]/u', $name) !== 1) {
        return array(null, 'empty');
    }
    if (preg_match('/[\p{Cc}\p{Zl}\p{Zp}]|(?!\x{200D})\p{Cf}/u', $name) !== 0) {
        return array(null, 'chars');
    }
    if (mb_strlen($name, 'UTF-8') > $max) {
        return array(null, 'long');
    }
    return array($name, null);
}
