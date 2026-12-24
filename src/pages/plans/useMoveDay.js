import { useRef } from 'react';

// Un solo spostamento di giorno alla volta nella pagina di una scheda: finché la richiesta di `moveDay` (quella di usePlans)
// è in corso, ogni altro tocco sulle frecce dei giorni si ignora (nessuna seconda POST: ripetuta sposterebbe due volte) e
// risponde false. Ritorna `moveDayOnce(scheda, giorno, direzione)`, che risolve come moveDay: true se il server ha spostato
// il giorno. Che una richiesta sia in corso lo mostra la freccia toccata (aria-busy, in DayMoveControls).
export default function useMoveDay(moveDay) {
  const busy = useRef(false);

  const moveDayOnce = async (plan, day, direction) => {
    if (busy.current) return false;
    busy.current = true;
    try {
      return await moveDay(plan, day, direction);
    } finally {
      busy.current = false;
    }
  };

  return { moveDayOnce };
}
