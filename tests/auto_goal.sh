#!/usr/bin/env bash
#
# auto_goal.sh — la storia dell'obiettivo settimanale automatico (giorni della scheda attiva, 3 senza scheda):
# la tabella gym_auto_goal_changes (migrazione 47, rilanciabile), la regola di quando vale un cambio (sale: da
# questa settimana se è lunedì o martedì, altrimenti dal lunedì dopo; scende: subito, e una settimana già
# raggiunta si chiude), tutti i punti che cambiano i giorni della scheda attiva o la scheda attiva, e le
# settimane passate giudicate con il loro obiettivo (salvataggio in ritardo, cambio data, allenamento tolto,
# registro ricostruito), l'export e l'eliminazione dell'account. I casi con «adesso» fissato girano nei fusi UTC,
# Europe/Rome, America/Los_Angeles e Asia/Tokyo in istanti scelti in modo che, in ogni fuso diverso da UTC, alcuni
# abbiano il giorno o la settimana locale diversi da quelli UTC (zoneMoments): una regola che leggesse in UTC l'istante
# che riceve li farebbe fallire (a Los Angeles il caso del cambio d'anno dà lo stesso esito con le due letture e non
# distingue il fuso). Passano l'istante a record_auto_goal_change e a keep_weekly_goal_for_new_days da soli: non
# passano da user_now() né dalla lettura del fuso della richiesta (per gli allenamenti la controlla time_zone.sh,
# che chiede un backend acceso). I casi che chiamano gli endpoint e le settimane passate girano anch'essi nei quattro
# fusi, ma leggono l'orologio vero: distinguono il fuso solo quando, all'ora del lancio, i quattro fusi non stanno tutti
# dallo stesso lato del passaggio da martedì a mercoledì o da domenica a lunedì, quindi lo fanno in certi lanci e non in
# tutti. La migrazione, l'export, l'eliminazione dell'account e le richieste contemporanee girano una volta sola. Le prove sono in tests/auto_goal_test.php.
#
#   tests/auto_goal.sh
#
# Avvia in Docker un MySQL usa e getta (tests/lib/throwaway_mysql.sh) e il backend con il server integrato di PHP
# (immagine web, 4 processi), e chiama gli endpoint veri con un token Bearer. Gli account di prova nascono nel
# database (nessuna registrazione).
#
# Richiede docker. Esce con 1 se un controllo fallisce, con 2 se la preparazione fallisce.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS="$ROOT/backend/database/schema_alter_migrations.sql"

source "$ROOT/tests/lib/throwaway_mysql.sh"
tm_setup ag

ok() { total=$((total + 1)); echo "  ✓ $1"; }
ko() { total=$((total + 1)); failed=$((failed + 1)); echo "  ✗ $1"; }
sql_value() { tm_sql -N -e "$1" 2>/dev/null; }

echo "Migrazione 47"
tm_sql -e "DROP TABLE IF EXISTS gym_auto_goal_changes" >/dev/null 2>&1
tm_run_section 47
[[ "$(sql_value "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'gym_progress_tracker' AND table_name = 'gym_auto_goal_changes'")" == "1" ]] \
    && ok "la sezione 47 crea la tabella (e si rilancia senza errori)" || ko "la sezione 47 crea la tabella"
[[ "$(sql_value "SELECT GROUP_CONCAT(column_name, ':', column_type ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = 'gym_progress_tracker' AND table_name = 'gym_auto_goal_changes'")" == "user_id:int,from_yearweek:int,goal:tinyint" ]] \
    && ok "colonne user_id, from_yearweek, goal" || ko "colonne user_id, from_yearweek, goal"
[[ "$(sql_value "SELECT delete_rule FROM information_schema.referential_constraints WHERE constraint_schema = 'gym_progress_tracker' AND table_name = 'gym_auto_goal_changes'")" == "CASCADE" ]] \
    && ok "la chiave esterna verso gym_users cancella a cascata" || ko "la chiave esterna verso gym_users cancella a cascata"

echo "Regole e endpoint"
tm_php_phase auto_goal_test.php rules

echo "Settimane passate, export, eliminazione dell'account"
tm_php_phase auto_goal_test.php past

echo
echo "$total controlli, $failed falliti"
[[ "$failed" -eq 0 ]]
