<?php
// Aiuti dei test con due connessioni (da includere con require, non da eseguire): una connessione di prova tiene
// aperta una transazione con i blocchi che prende il codice corretto, e l'endpoint vero fa la sua parte.

// Esegue $work sulla connessione di prova e conferma. Ritorna null se riesce, altrimenti il codice dell'errore MySQL
// (1213 = Deadlock found) dopo aver annullato la transazione
function holderCommit($holder, callable $work)
{
    try {
        $work();
        $holder->commit();
        return null;
    } catch (PDOException $e) {
        if ($holder->inTransaction()) {
            $holder->rollBack();
        }
        return $e->errorInfo[1] ?? $e->getCode();
    }
}
// Il blocco della riga dell'utente, con la stessa istruzione di WorkoutPlan::lockUser e User::deleteRecords
function holdUserLock($h, $userId)
{
    $h->prepare("SELECT id FROM gym_users WHERE id = ? FOR UPDATE")->execute([$userId]);
}
// Il blocco delle schede dell'utente (di una sola con $planId), con la stessa istruzione di WorkoutPlan::deleteDaysAndExercises
function holdPlansLock($h, $userId, $planId = null)
{
    $h->prepare("SELECT p.id FROM gym_workout_plans p WHERE p.user_id = ?" . ($planId === null ? "" : " AND p.id = ?") . " ORDER BY p.id FOR UPDATE")
        ->execute($planId === null ? [$userId] : [$userId, $planId]);
}
