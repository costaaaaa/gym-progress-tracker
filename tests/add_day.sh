#!/usr/bin/env bash
#
# add_day.sh — aggiungere giorni a una scheda che ne ha già (workout/create_days.php): i giorni nuovi vanno dopo
# l'ultimo presente (anche dopo un'eliminazione e con richieste contemporanee), i nomi si controllano come in
# create_plan.php, il tetto del livello e la sola lettura valgono come prima, il campo facoltativo
# keep_weekly_goal lascia com'è l'obiettivo settimanale automatico (nei fusi UTC, Europe/Rome, America/Los_Angeles
# e Asia/Tokyo), l'obiettivo automatico si ferma a 7, e workout/read_plans.php ed export.php ordinano i giorni
# anche per id. Le prove sono in tests/add_day_test.php.
#
#   tests/add_day.sh
#
# Avvia in Docker un MySQL usa e getta (tests/lib/throwaway_mysql.sh) e il backend con il server integrato di PHP
# (immagine web, 4 processi), e chiama gli endpoint veri con un token Bearer. Gli account di prova nascono nel
# database (nessuna registrazione).
#
# Richiede docker. Esce con 1 se un controllo fallisce, con 2 se la preparazione fallisce.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

source "$ROOT/tests/lib/throwaway_mysql.sh"
tm_setup ad

tm_php_phase add_day_test.php run

echo
echo "$total controlli, $failed falliti"
[[ "$failed" -eq 0 ]]
