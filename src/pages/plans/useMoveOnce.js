import { useRef, useState } from 'react';

// Un solo spostamento alla volta nella pagina di una scheda, di giorno o di esercizio: finché la richiesta di `moveDay` o di
// `moveExercise` (quelle di usePlans) è in corso, ogni altro tocco sulle frecce dei giorni e degli esercizi si ignora (nessuna
// seconda POST: ripetuta sposterebbe due volte; e la rilettura di un esercizio potrebbe rimettere a schermo l'ordine vecchio dei
// giorni) e risponde false, senza cambiare niente. Ritorna `moveDayOnce(scheda, giorno, direzione)` e
// `moveExerciseOnce(giorno, esercizio, direzione)`, che risolvono come moveDay e moveExercise: true se il server ha spostato,
// e `busy`: `{ kind, id, direction }` della richiesta in corso (`kind` è 'day' o 'exercise', perché un giorno e un esercizio
// possono avere lo stesso id), null se non ce n'è. Lo stato «occupato» sta qui, dove sta la guardia, perché un tocco ignorato
// non può toccarlo (le frecce lo mostrano con aria-busy).
export default function useMoveOnce(moveDay, moveExercise) {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(null);

  const once = async (kind, id, direction, run) => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy({ kind, id, direction });
    try {
      return await run();
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  };

  const moveDayOnce = (plan, day, direction) => once('day', day.id, direction, () => moveDay(plan, day, direction));
  const moveExerciseOnce = (day, exercise, direction) => once('exercise', exercise.id, direction, () => moveExercise(day, exercise, direction));

  return { moveDayOnce, moveExerciseOnce, busy };
}
