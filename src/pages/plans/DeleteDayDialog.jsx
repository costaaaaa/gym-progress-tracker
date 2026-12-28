import { useEffect, useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogContentText } from '@mui/material';
import { useTranslation } from 'react-i18next';
import ButtonSpinner from '../../components/ButtonSpinner';
import DialogTitleWithClose from '../../components/DialogTitleWithClose';
import { savedDraftDayId } from '../../utils/focusDraft';
import goalChangeText from './goalChangeText';
import { SHRINK_DIALOG_WRAP } from '../../theme/dialogActionsWrap';

// Conferma di eliminazione di un giorno: aperto quando `day` è valorizzato. `onDelete(giorno)` elimina e il dialog
// si chiude comunque. `features` sono le funzioni dell'account. Per una scheda attiva `goalDays` è il numero dei suoi
// giorni (null se non è attiva) e `readGoalBeforeDeleteDay(giorni)` dice se l'obiettivo settimanale automatico cambierebbe
// ({ from, to, rises }, altrimenti null): la conferma lo scrive, come semplice informazione.
const DeleteDayDialog = ({ day, onClose, onDelete, features, goalDays = null, readGoalBeforeDeleteDay }) => {
  const { t } = useTranslation();
  const [deleteDayLoading, setDeleteDayLoading] = useState(false);
  const [goalChange, setGoalChange] = useState(null);

  useEffect(() => {
    setGoalChange(null);
    if (!day || goalDays === null || !readGoalBeforeDeleteDay) return undefined;
    // Chiudendo la finestra la risposta in volo non vale più: non deve comparire in quella aperta dopo
    let current = true;
    readGoalBeforeDeleteDay(goalDays).then((goal) => {
      if (current) setGoalChange(goal);
    });
    return () => { current = false; };
  }, [day, goalDays, readGoalBeforeDeleteDay]);

  // Senza focus_session_edit (piano Gratis) un allenamento Focus salvato su questo browser su un giorno eliminato non
  // si potrebbe più registrare: si elimina il giorno solo dopo averlo salvato o scartato. Plus e Pro lo salvano
  // comunque. Finché user/read.php carica, o se fallisce, `features` è vuoto e il blocco vale anche per Plus e Pro
  // (scelta prudente). Una sessione in corso su un altro dispositivo da qui non si vede: limite accettato.
  const draftDayId = savedDraftDayId();
  const draftBlocksDelete = !!day && !features.includes('focus_session_edit')
    && draftDayId !== null && String(draftDayId) === String(day.id);

  const handleConfirm = async () => {
    if (!day) return;
    setDeleteDayLoading(true);
    try {
      await onDelete(day);
    } finally {
      setDeleteDayLoading(false);
      onClose();
    }
  };

  return (
    <Dialog
      open={!!day}
      onClose={() => !deleteDayLoading && onClose()}
      sx={SHRINK_DIALOG_WRAP.rootSx}
      PaperProps={{ sx: SHRINK_DIALOG_WRAP.paperSx }}
      aria-labelledby="delete-day-title"
      aria-describedby="delete-day-description"
    >
      <DialogTitleWithClose id="delete-day-title" onClose={onClose} blocked={deleteDayLoading}>{t('plans.delete_day.title')}</DialogTitleWithClose>
      <DialogContent>
        <DialogContentText id="delete-day-description" sx={{ color: 'text.primary' }} component="div">
          {draftBlocksDelete ? t('plans.delete_day.in_progress') : (
            <>
              {t('plans.delete_day.text')}
              <Box sx={{ mt: 1.5 }}>{t('plans.delete_plan.history_kept')}</Box>
              {goalChange && <Box sx={{ mt: 1.5 }}>{goalChangeText(t, goalChange)}</Box>}
            </>
          )}
          {day && (
            <Box sx={{ mt: 2, fontWeight: 'bold' }}>{t('plans.delete_day.name', { name: day.name })}</Box>
          )}
        </DialogContentText>
      </DialogContent>
      <DialogActions sx={SHRINK_DIALOG_WRAP.actionsSx}>
        <Button onClick={onClose} color="primary" disabled={deleteDayLoading}>{t('common.cancel')}</Button>
        <Button
          onClick={handleConfirm}
          color="error"
          variant="contained"
          disabled={deleteDayLoading || draftBlocksDelete}
          startIcon={deleteDayLoading ? <ButtonSpinner /> : undefined}
        >
          {deleteDayLoading ? t('plans.deleting') : t('common.delete')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default DeleteDayDialog;
