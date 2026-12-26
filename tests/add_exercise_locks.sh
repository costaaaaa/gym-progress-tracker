#!/usr/bin/env bash
#
# add_exercise_locks.sh — aggiungere (workout/add_exercise.php) e modificare (workout/update_exercise.php) esercizi in scheda
# con richieste contemporanee non fallisce più con lo stallo 1213 (Deadlock found, 503): tredici casi da 60 richieste (6 insieme,
# 10 giri) tra giorni diversi, stesso giorno, utenti diversi, esercizi vicini e aggiunte e modifiche insieme; in ognuno tutte le
# richieste finiscono con 201 o 200, il log del server non ha stalli, le posizioni del giorno sono 1..n e ogni esercizio ha il
# numero di serie giusto. Poi il tetto di 30 esercizi per giorno, esatto (29 esercizi e sei aggiunte insieme: una 201 e cinque
# 409, per cinque giri), e cinque casi con una connessione di prova che tiene aperto un blocco (aggiunta non confermata: la richiesta
# aspetta il blocco del giorno e vede il trentesimo esercizio; giorno in eliminazione: la richiesta risponde 404; scheda o account
# in eliminazione, ferma prima dei giorni: l'eliminazione si conferma senza stallo e la richiesta risponde 404; lettura del massimo
# con gap lock in REPEATABLE READ: l'aggiunta a un altro giorno non va in stallo con l'inserimento che segue). Le prove sono in
# tests/add_exercise_locks_test.php.
#
#   tests/add_exercise_locks.sh
#
# Avvia in Docker un MySQL usa e getta (tests/lib/throwaway_mysql.sh) e il backend con il server integrato di PHP
# (immagine web, 8 processi), e chiama gli endpoint veri con un token Bearer. Gli account di prova nascono nel database
# (nessuna registrazione).
#
# Richiede docker. Esce con 1 se un controllo fallisce, con 2 se la preparazione fallisce.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

source "$ROOT/tests/lib/throwaway_mysql.sh"
tm_setup ae

tm_php_phase add_exercise_locks_test.php run

echo
echo "$total controlli, $failed falliti"
[[ "$failed" -eq 0 ]]
