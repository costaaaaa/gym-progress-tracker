#!/usr/bin/env bash
#
# correggi_serie.sh — correzione di una serie di un allenamento già salvato (workout_history/update_set.php) e `id` delle
# serie in workout_history/read.php: correzione riuscita e riletta, tonnellaggio spostato della differenza (su, giù,
# riscaldamento, peso 0, mai sotto zero), punti, livelli, premi, streak e traguardi invariati, serie di un altro utente
# o che non esiste (404), valori fuori limite (400 con il codice), senza accesso (401), correzione identica (nessuna
# scrittura), tecnica su un riscaldamento, correzioni contemporanee e limite di frequenza. Le prove sono in
# tests/correggi_serie_test.php.
#
#   tests/correggi_serie.sh
#
# Avvia in Docker un MySQL usa e getta (tests/lib/throwaway_mysql.sh) e il backend con il server integrato di PHP
# (immagine web), e chiama gli endpoint veri.
#
# Richiede docker. Esce con 1 se un controllo fallisce, con 2 se la preparazione fallisce.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

source "$ROOT/tests/lib/throwaway_mysql.sh"
tm_setup cs

echo "Endpoint"
tm_php_phase correggi_serie_test.php run

echo
echo "$total controlli, $failed falliti"
[[ "$failed" -eq 0 ]]
