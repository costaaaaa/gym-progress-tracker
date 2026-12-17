import { useId } from 'react';
import { Button, Dialog, DialogActions, DialogContent } from '@mui/material';
import { useTranslation } from 'react-i18next';
import DialogTitleWithClose from './DialogTitleWithClose';
import { FULL_WIDTH_DIALOG_WRAP_GROWN } from '../theme/dialogActionsWrap';

// Finestra di un'impostazione: il titolo della riga (una volta sola, non si ripete dentro) con la X «Chiudi» in testata e il
// controllo in `children`, senza pulsanti in fondo. Un campo che si conferma (`onSave`) ha in più in fondo «Annulla» e «Salva», e
// la X resta accanto e vale «Annulla». Con `saving` (un salvataggio in corso) non si chiude né con la X o «Annulla» né con Esc né
// col clic fuori, così l'esito non arriva a finestra chiusa, e «Salva» non parte una seconda volta. I pulsanti e la X restano
// normali (aria-disabled): un pulsante `disabled` perderebbe il fuoco.
const SettingDialog = ({ open, title, onClose, onSave, saving = false, children }) => {
  const { t } = useTranslation();
  const titleId = useId();
  const closeUnlessSaving = () => { if (!saving) onClose(); };
  const saveUnlessSaving = () => { if (!saving) onSave(); };

  return (
    <Dialog open={open} onClose={closeUnlessSaving} fullWidth maxWidth="xs" aria-labelledby={titleId} PaperProps={{ sx: FULL_WIDTH_DIALOG_WRAP_GROWN.paperSx }}>
      <DialogTitleWithClose id={titleId} onClose={onClose} blocked={saving}>{title}</DialogTitleWithClose>
      <DialogContent>{children}</DialogContent>
      {onSave && (
        <DialogActions sx={FULL_WIDTH_DIALOG_WRAP_GROWN.actionsSx}>
          <Button onClick={closeUnlessSaving} aria-disabled={saving || undefined} sx={{ minHeight: 44, fontSize: '1rem' }}>{t('common.cancel')}</Button>
          <Button variant="contained" onClick={saveUnlessSaving} aria-disabled={saving || undefined} sx={{ minHeight: 44, fontSize: '1rem' }}>{t('common.save')}</Button>
        </DialogActions>
      )}
    </Dialog>
  );
};

export default SettingDialog;
