import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Typography, Button, Dialog, DialogActions, DialogContent } from '@mui/material';
import ChangePreview from '../../components/ChangePreview';
import DialogTitleWithClose from '../../components/DialogTitleWithClose';
import { SHRINK_DIALOG_WRAP } from '../../theme/dialogActionsWrap';

// Conferma dell'eliminazione, con ciò che si perde (lo chiede previewDelete(id)). Aperto quando `workout` c'è.
// Punti, streak e traguardi sono del modulo Livelli: con `showLevels` falso non si mostrano.
const DeleteWorkoutDialog = ({ workout, onClose, onConfirm, previewDelete, showLevels, weightUnit }) => {
  const { t } = useTranslation();
  const [preview, setPreview] = useState(null);
  const [previewFailed, setPreviewFailed] = useState(false); // l'anteprima è stata chiesta e non è arrivata

  useEffect(() => {
    setPreview(null);
    setPreviewFailed(false);
    if (!workout) return undefined;
    let cancelled = false;
    previewDelete(workout.id).then(data => {
      if (cancelled) return;
      if (data?.success) setPreview(data);
      else setPreviewFailed(true);
    });
    return () => { cancelled = true; };
  }, [workout, previewDelete]);

  const resetPreview = () => {
    setPreview(null);
    setPreviewFailed(false);
  };

  const handleClose = () => {
    onClose();
    resetPreview();
  };

  const handleConfirm = () => {
    // Mentre il dialog si chiude il pulsante è ancora cliccabile, ma l'allenamento non c'è più
    if (!workout) return;
    onConfirm(workout);
    resetPreview();
  };

  return (
    <Dialog open={!!workout} onClose={handleClose} sx={SHRINK_DIALOG_WRAP.rootSx} PaperProps={{ sx: SHRINK_DIALOG_WRAP.paperSx }}>
      <DialogTitleWithClose onClose={handleClose}>{t('history.delete.title')}</DialogTitleWithClose>
      <DialogContent>
        {t('history.delete.body')}
        <ChangePreview preview={preview} failed={previewFailed} showLevels={showLevels} weightUnit={weightUnit} sx={{ mt: 1.5 }} />
        {workout?.health_written && (
          <Typography sx={{ mt: 1.5 }}>{t('history.delete.health_note')}</Typography>
        )}
      </DialogContent>
      <DialogActions sx={SHRINK_DIALOG_WRAP.actionsSx}>
        <Button onClick={handleClose}>{t('common.cancel')}</Button>
        <Button onClick={handleConfirm} color="error" variant="contained">{t('history.delete.confirm')}</Button>
      </DialogActions>
    </Dialog>
  );
};

export default DeleteWorkoutDialog;
