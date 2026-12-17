#!/usr/bin/env bash
#
# sostituisci_allenamento_rollback.sh — un errore dentro la transazione di workout/record_workout.php dopo la
# cancellazione dell'allenamento sostituito (replaces_workout_id) lascia tutto com'era: il vecchio con le sue
# serie, i premi e i totali di gamification, nessun allenamento nuovo. Le prove sono in
# tests/sostituisci_allenamento_rollback_test.php; il resto della sostituzione è in tests/sostituisci_allenamento.sh.
#
#   tests/sostituisci_allenamento_rollback.sh
#
# Avvia in Docker un MySQL usa e getta (tests/lib/throwaway_mysql.sh) e il backend con il server integrato di PHP
# (immagine web), e chiama l'endpoint vero; l'errore è un trigger nel database di prova, che con le API non si ottiene.
#
# Richiede docker. Esce con 1 se un controllo fallisce, con 2 se la preparazione fallisce.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

source "$ROOT/tests/lib/throwaway_mysql.sh"
tm_setup so

tm_php_phase sostituisci_allenamento_rollback_test.php run

echo
echo "$total controlli, $failed falliti"
[[ "$failed" -eq 0 ]]
