import { useRef, useState } from 'react';
import RenameDayDialog from './RenameDayDialog';

// La rinomina di un giorno nella pagina della scheda: quale giorno, se la finestra è aperta e dove tornare con il fuoco.
// `renameDay(giorno, nome, onError)` è quello di usePlans: la finestra gli dà `onError`, per scrivere l'errore al suo interno.
// Ritorna `openRename(giorno, elemento)`, da dare al nome del giorno (`elemento` è il pulsante toccato), e `renameDialog`, la
// finestra da mettere nella pagina.
// Chiusa la finestra il giorno resta ancora a dissolvenza finita (`onExited`), poi il fuoco torna sul nome del giorno:
// non su quello che aveva il fuoco all'apertura, perché alcuni browser non danno il fuoco al pulsante toccato.
export default function useRenameDay(renameDay) {
  const [day, setDay] = useState(null);
  const [open, setOpen] = useState(false);
  const opener = useRef(null);

  const openRename = (target, element) => {
    opener.current = element;
    setDay(target);
    setOpen(true);
  };

  const renameDialog = (
    <RenameDayDialog
      open={open}
      day={day}
      onClose={() => setOpen(false)}
      onSave={renameDay}
      onExited={() => {
        setDay(null);
        opener.current?.focus();
      }}
    />
  );

  return { openRename, renameDialog };
}
