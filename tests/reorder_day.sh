#!/usr/bin/env bash
#
# reorder_day.sh — riordinare i giorni di una scheda (workout/reorder_day.php): un giorno scambia posto con il vicino
# (su o giù) e i giorni si rinumerano 1..n, anche da buchi e pareggi; primo «su» e ultimo «giù» non fanno niente; cambia
# solo day_order; giorno di un altro utente 404, scheda in sola lettura 409, dati sbagliati 400, senza sessione 401; il
# giorno proposto per il prossimo allenamento (Home e Focus) segue il nuovo ordine; e a due connessioni: la richiesta
# aspetta il blocco della scheda preso da un'eliminazione di giorno o da un'aggiunta in corso, due riordini insieme si
# mettono in fila, un altro utente non la ferma né la manda in stallo. Le prove sono in tests/reorder_day_test.php.
#
#   tests/reorder_day.sh
#
# Avvia in Docker un MySQL usa e getta (tests/lib/throwaway_mysql.sh) e il backend con il server integrato di PHP
# (immagine web, 4 processi), e chiama gli endpoint veri con un token Bearer. Gli account di prova nascono nel
# database (nessuna registrazione).
#
# Richiede docker. Esce con 1 se un controllo fallisce, con 2 se la preparazione fallisce.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

source "$ROOT/tests/lib/throwaway_mysql.sh"
tm_setup ro

tm_php_phase reorder_day_test.php run

echo
echo "$total controlli, $failed falliti"
[[ "$failed" -eq 0 ]]
