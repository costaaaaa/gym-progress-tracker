import { Dialog, DialogActions, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import DialogTitleWithClose from './DialogTitleWithClose';

// Conferma delle ripetizioni insolite (vedi repsNeedConfirm), per la serie in corso e per la correzione di una fatta.
// Senza stili è una finestra come le altre dell'app; `rootSx`, `paperSx`, `titleSx`, `actionsSx`, `cancelSx` e `confirmSx` li passa chi la usa (il Focus).
export default function RepsConfirmDialog({ open, reps, onClose, onConfirm, rootSx, paperSx, titleSx, actionsSx, cancelSx, confirmSx }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} sx={rootSx} PaperProps={{ sx: paperSx }}>
      <DialogTitleWithClose onClose={onClose} sx={titleSx}>{t('record.confirm_reps', { reps: parseInt(reps, 10) })}</DialogTitleWithClose>
      <DialogActions sx={actionsSx}>
        <Button onClick={onClose} sx={cancelSx}>{t('record.fix')}</Button>
        <Button onClick={onConfirm} sx={confirmSx}>{t('record.confirm_yes')}</Button>
      </DialogActions>
    </Dialog>
  );
}
