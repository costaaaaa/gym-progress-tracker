import { Button, Dialog, DialogActions, DialogContent, DialogContentText } from '@mui/material';
import { useTranslation } from 'react-i18next';
import DialogTitleWithClose from './DialogTitleWithClose';
import { FULL_WIDTH_DIALOG_WRAP_GROWN } from '../theme/dialogActionsWrap';

// Conferma di un'azione che non si annulla (eliminare una misurazione, uscire da un gruppo, rimuovere un membro): titolo con la X
// «Chiudi» in testata (vale «Annulla»), testo, «Annulla» e il pulsante dell'azione in rosso pieno senza icona. Aperto quando `open`
// è vero; `onConfirm` parte al tocco di `cta` e la finestra si chiude con `onClose`. Mentre si chiude (`open` falso, dissolvenza in corso) un secondo
// tocco su `cta` non rilancia l'azione; i pulsanti non si spengono, per non cambiare colore durante la dissolvenza.
const ConfirmDialog = ({ open, title, text, cta, onConfirm, onClose }) => {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth PaperProps={{ sx: FULL_WIDTH_DIALOG_WRAP_GROWN.paperSx }}>
      <DialogTitleWithClose onClose={onClose}>{title}</DialogTitleWithClose>
      <DialogContent><DialogContentText sx={{ color: 'text.primary' }}>{text}</DialogContentText></DialogContent>
      <DialogActions sx={FULL_WIDTH_DIALOG_WRAP_GROWN.actionsSx}>
        <Button onClick={onClose} sx={{ fontSize: '1rem' }}>{t('common.cancel')}</Button>
        <Button color="error" variant="contained" onClick={open ? onConfirm : undefined} sx={{ fontSize: '1rem' }}>{cta}</Button>
      </DialogActions>
    </Dialog>
  );
};

export default ConfirmDialog;
