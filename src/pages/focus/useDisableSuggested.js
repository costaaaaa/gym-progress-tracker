import { useRef, useState } from 'react';

// «Non suggerire più» (#235) dentro una finestra, uno solo per la finestra «Dischi» e per quella che spiega la riga del peso suggerito:
// - `disable()`: salva (`onDisable` dice se è riuscito). Un secondo tocco durante il salvataggio è ignorato. Se riesce chiude la
//   finestra (`onClose`) e l'avviso (`onSuggestedOff`) parte solo a finestra uscita, quando la pagina si legge di nuovo (`afterExit`);
//   se non riesce resta l'errore (`error`; `busy` dice che sta salvando), che sparisce alla riapertura;
// - `close()`: chiude la finestra, ma non durante il salvataggio, così il fuoco non finisce su un bottone che poi sparisce;
// - `afterExit()`: da chiamare quando la finestra è uscita.
export default function useDisableSuggested({ open, onDisable, onClose, onSuggestedOff }) {
  const [disabling, setDisabling] = useState(false);
  // Esito del salvataggio, letto dentro la finestra (la pagina dietro è nascosta ai lettori di schermo)
  const [error, setError] = useState(false);
  const announceOff = useRef(false);
  // Alla riapertura l'errore del salvataggio precedente non c'è più
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setError(false);
  }

  const disable = async () => {
    if (disabling) return;
    setDisabling(true);
    setError(false);
    const ok = await onDisable();
    setDisabling(false);
    if (ok) {
      announceOff.current = true;
      onClose();
    } else {
      setError(true);
    }
  };
  const close = () => { if (!disabling) onClose(); };
  const afterExit = () => {
    if (announceOff.current) {
      announceOff.current = false;
      onSuggestedOff();
    }
  };
  return { busy: disabling, error, disable, close, afterExit };
}
