#!/usr/bin/env bash
#
# rename_day.sh — rinominare un giorno di una scheda (workout/update_day.php): cambia solo il nome (ripulito dagli
# spazi, non vuoto, al massimo 50 caratteri contati come caratteri), l'ordine e gli altri giorni restano, due giorni
# possono avere lo stesso nome, il giorno deve essere di una scheda dell'utente (404) e la scheda non in sola
# lettura (409), e lo storico degli allenamenti già fatti mostra il nome nuovo. Le prove sono in
# tests/rename_day_test.php.
#
#   tests/rename_day.sh
#
# Avvia in Docker un MySQL usa e getta (tests/lib/throwaway_mysql.sh) e il backend con il server integrato di PHP
# (immagine web), e chiama l'endpoint vero con un token Bearer. Gli account di prova nascono nel database
# (nessuna registrazione).
#
# Richiede docker. Esce con 1 se un controllo fallisce, con 2 se la preparazione fallisce.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

source "$ROOT/tests/lib/throwaway_mysql.sh"
tm_setup rd

tm_php_phase rename_day_test.php run

echo
echo "$total controlli, $failed falliti"
[[ "$failed" -eq 0 ]]
