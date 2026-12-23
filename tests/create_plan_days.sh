#!/usr/bin/env bash
#
# create_plan_days.sh — controlla il campo facoltativo `days` di workout/create_plan.php: la scheda e i
# suoi giorni nascono nella stessa transazione (tutto o niente), i tetti del livello si controllano prima
# di creare qualcosa, la regola «al più una scheda attiva» non cambia e senza `days` la risposta è quella di sempre.
#
#   tests/create_plan_days.sh
#
# Avvia in Docker un MySQL usa e getta (tests/lib/throwaway_mysql.sh) e il backend con il server
# integrato di PHP (immagine web), e chiama gli endpoint veri con un token Bearer. Gli account di
# prova nascono nel database (nessuna registrazione). Le prove sono in tests/create_plan_days_test.php.
#
# Richiede docker. Esce con 1 se un controllo fallisce, con 2 se la preparazione fallisce.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

source "$ROOT/tests/lib/throwaway_mysql.sh"
tm_setup cpd

tm_php_phase create_plan_days_test.php run

echo
echo "$total controlli, $failed falliti"
[[ "$failed" -eq 0 ]]
