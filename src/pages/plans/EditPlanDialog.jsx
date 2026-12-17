import { useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import ButtonSpinner from '../../components/ButtonSpinner';
import DialogTitleWithClose from '../../components/DialogTitleWithClose';
import { FULL_WIDTH_DIALOG_WRAP_GROWN } from '../../theme/dialogActionsWrap';

const valuesOf = (plan) => ({ name: plan?.name ?? '', description: plan?.description || '' });

// Nome e descrizione di una scheda. `plan` resta valorizzato finché il dialog si chiude; a ogni apertura i campi
// ripartono da lì. `onSave(scheda, valori)` restituisce true se il server ha accettato: allora il dialog si chiude.
const EditPlanDialog = ({ open, plan, onClose, onSave }) => {
  const { t } = useTranslation();
  const [values, setValues] = useState(() => valuesOf(plan));
  const [updatePlanLoading, setUpdatePlanLoading] = useState(false);

  // A ogni apertura i campi ripartono dalla scheda, durante il render e non in un effetto
  const [last, setLast] = useState({ plan, open });
  if (plan !== last.plan || open !== last.open) {
    setLast({ plan, open });
    if (open) setValues(valuesOf(plan));
  }

  const handleSave = async () => {
    if (!values.name.trim() || !plan) return;

    setUpdatePlanLoading(true);
    try {
      if (await onSave(plan, values)) onClose();
    } finally {
      setUpdatePlanLoading(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => !updatePlanLoading && onClose()} maxWidth="sm" fullWidth PaperProps={{ sx: FULL_WIDTH_DIALOG_WRAP_GROWN.paperSx }}>
      <DialogTitleWithClose onClose={onClose} blocked={updatePlanLoading}>{t('plans.edit_dialog.title')}</DialogTitleWithClose>
      <DialogContent>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
          <TextField
            autoFocus
            label={t('plans.new_dialog.name')}
            type="text"
            fullWidth
            value={values.name}
            onChange={(e) => setValues({ ...values, name: e.target.value })}
          />
          <TextField
            label={t('plans.new_dialog.description')}
            type="text"
            fullWidth
            multiline
            rows={2}
            value={values.description}
            onChange={(e) => setValues({ ...values, description: e.target.value })}
          />
        </Box>
      </DialogContent>
      <DialogActions sx={FULL_WIDTH_DIALOG_WRAP_GROWN.actionsSx}>
        <Button onClick={onClose} disabled={updatePlanLoading}>{t('common.cancel')}</Button>
        <Button
          onClick={handleSave}
          variant="contained"
          disabled={!values.name || updatePlanLoading}
          startIcon={updatePlanLoading ? <ButtonSpinner /> : null}
        >
          {updatePlanLoading ? t('plans.saving') : t('common.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default EditPlanDialog;
