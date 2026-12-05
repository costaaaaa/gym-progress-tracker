import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

// «Una serie alla volta» delle liste di serie che si correggono (la finestra «Serie fatte» del Focus e la pagina di un
// allenamento nello Storico): quale riga è in modifica, il salvataggio, l'errore, l'esito letto da un `role="status"` e il
// fuoco che torna sulla riga quando il modulo si chiude. Non sa come si disegna niente.
//
// `onSave(id, valori)` salva e risponde subito (Focus prima del salvataggio dell'allenamento) o con una promessa (Storico e Focus
// dopo il salvataggio): { error } = rifiutato, il modulo resta aperto col messaggio; altro = riuscito. `startEditing`: la riga aperta fin dall'inizio.
// Ritorna editing (id della riga aperta o null), saving, error, message (da mostrare in una regione role="status"),
// open(id), close(id), save(id, valori) e rowRef(id) (il `ref` del bottone della riga).
export default function useSetCorrection({ onSave, startEditing = null }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(startEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const rowRefs = useRef({});
  const busy = useRef(false); // un secondo invio mentre il primo aspetta non parte
  // Chiusa la modifica (Salva o Annulla) il fuoco torna alla riga di quella serie
  const returnTo = useRef(null);
  useEffect(() => {
    if (editing === null && returnTo.current !== null) {
      rowRefs.current[returnTo.current]?.focus();
      returnTo.current = null;
    }
  }, [editing]);

  const open = (id) => {
    if (busy.current) return;
    // La regione riparte vuota a ogni modifica: lo stesso esito di prima verrebbe riletto
    setMessage('');
    setError('');
    setEditing(id);
  };
  const close = (id) => {
    returnTo.current = id;
    setError('');
    setEditing(null);
  };
  const save = (id, changes) => {
    if (busy.current) return;
    const finish = (result) => {
      busy.current = false;
      setSaving(false);
      if (result?.error) {
        setError(result.error);
      } else {
        setMessage(t('focus.edit_set.done'));
        close(id);
      }
    };
    const outcome = onSave(id, changes);
    if (typeof outcome?.then !== 'function') {
      finish(outcome);
      return;
    }
    busy.current = true;
    setSaving(true);
    setError('');
    outcome.then(finish);
  };
  const rowRef = (id) => (el) => { rowRefs.current[id] = el; };

  return { editing, saving, error, message, open, close, save, rowRef };
}
