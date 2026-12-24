import { useRef, useState } from 'react';

// Un solo spostamento di giorno alla volta nella pagina di una scheda: finché la richiesta di `moveDay` (quella di usePlans)
// è in corso, ogni altro tocco sulle frecce dei giorni si ignora (nessuna seconda POST: ripetuta sposterebbe due volte) e
// risponde false, senza cambiare niente. Ritorna `moveDayOnce(scheda, giorno, direzione)`, che risolve come moveDay: true se
// il server ha spostato il giorno, e `busy`: `{ dayId, direction }` della richiesta in corso, null se non ce n'è. Lo stato
// «occupato» sta qui, dove sta la guardia, perché un tocco ignorato non può toccarlo (le frecce lo mostrano con aria-busy).
export default function useMoveDay(moveDay) {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(null);

  const moveDayOnce = async (plan, day, direction) => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy({ dayId: day.id, direction });
    try {
      return await moveDay(plan, day, direction);
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  };

  return { moveDayOnce, busy };
}
