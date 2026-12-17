#!/usr/bin/env bash
#
# sostituisci_allenamento_concorrenza.sh — workout/record_workout.php con replaces_workout_id e altre richieste dello
# stesso utente in corso: il lock della riga di gamification è la prima istruzione della transazione di ogni salvataggio,
# quindi la sostituzione vede un altro salvataggio confermato mentre aspettava (pausa fra sessioni con XP, conteggio
# delle sessioni), non dichiara cancellato un allenamento che ha cancellato un'altra richiesta, e insieme a salvataggi
# normali con la scelta del bilanciere non va in deadlock. Le prove sono in tests/sostituisci_allenamento_concorrenza_test.php.
#
#   tests/sostituisci_allenamento_concorrenza.sh
#
# Avvia in Docker un MySQL usa e getta (tests/lib/throwaway_mysql.sh) e il backend con il server integrato di PHP
# (immagine web, 6 processi); una seconda connessione tiene il lock e fa da «altra richiesta».
#
# Richiede docker. Esce con 1 se un controllo fallisce, con 2 se la preparazione fallisce.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

source "$ROOT/tests/lib/throwaway_mysql.sh"
tm_setup sc

tm_php_phase sostituisci_allenamento_concorrenza_test.php run

echo
echo "$total controlli, $failed falliti"
[[ "$failed" -eq 0 ]]
