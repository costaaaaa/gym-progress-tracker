import { useState } from 'react';
import {
  Box, Button, Dialog, DialogActions, DialogContent, FormControl, InputLabel, MenuItem, Select, TextField
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import LockedRow from '../../components/LockedRow';
import DialogTitleWithClose from '../../components/DialogTitleWithClose';
import SettingOutcome from '../../components/SettingOutcome';
import { FULL_WIDTH_DIALOG_WRAP_GROWN } from '../../theme/dialogActionsWrap';
import WrapPlaceholderField from '../../components/WrapPlaceholderField';

const MAX_DAY_OPTIONS = 7; // giorni offerti al massimo nella nuova scheda

// «Nuova scheda». `onCreate(valori, giorni, onError)` restituisce true se la scheda è stata creata: allora il dialog si
// chiude e riparte vuoto; se no resta aperto, con quello che si è scritto, e l'errore si legge qui dentro (regione `alert`
// sotto i campi: con la finestra aperta il resto della pagina è nascosto ai lettori di schermo, la notifica della pagina non
// verrebbe letta). L'errore si svuota a ogni invio, prima della richiesta (uno uguale al precedente viene riletto), e a ogni
// apertura. `dayLimit` è il tetto di giorni per scheda dell'account (null se non si conosce).
const NewPlanDialog = ({ open, onClose, onCreate, dayLimit, isFree }) => {
  const { t } = useTranslation();
  const [newPlan, setNewPlan] = useState({
    name: '',
    description: ''
  });
  const [numDays, setNumDays] = useState(1);
  const [error, setError] = useState('');
  const maxDays = Math.min(MAX_DAY_OPTIONS, dayLimit ?? MAX_DAY_OPTIONS);

  // A ogni apertura l'errore di prima non resta, durante il render e non in un effetto
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setError('');
  }

  const handleCreate = async () => {
    setError('');
    if (await onCreate(newPlan, numDays, setError)) {
      onClose();
      setNewPlan({
        name: '',
        description: ''
      });
      setNumDays(1);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth PaperProps={{ sx: FULL_WIDTH_DIALOG_WRAP_GROWN.paperSx }}>
      <DialogTitleWithClose onClose={onClose}>{t('plans.new')}</DialogTitleWithClose>
      <DialogContent>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
          <WrapPlaceholderField
            autoFocus
            label={t('plans.new_dialog.name')}
            fullWidth
            placeholder={t('plans.new_dialog.name_placeholder')}
            value={newPlan.name}
            onChange={(e) => setNewPlan({ ...newPlan, name: e.target.value })}
          />
          <TextField
            label={t('plans.new_dialog.description')}
            type="text"
            fullWidth
            multiline
            minRows={2}
            placeholder={t('plans.new_dialog.description_placeholder')}
            value={newPlan.description}
            onChange={(e) => setNewPlan({ ...newPlan, description: e.target.value })}
          />
          <FormControl fullWidth>
            <InputLabel id="num-days-label">{t('plans.new_dialog.days')}</InputLabel>
            <Select
              labelId="num-days-label"
              value={numDays}
              label={t('plans.new_dialog.days')}
              onChange={(e) => setNumDays(parseInt(e.target.value, 10))}
            >
              {Array.from({ length: maxDays }, (_, i) => i + 1).map((num) => (
                <MenuItem key={num} value={num}>
                  {t('plans.new_dialog.days_option', { count: num })}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          {isFree && maxDays < MAX_DAY_OPTIONS && (
            <LockedRow sx={{ mb: 0 }}>{t('plans.locked_days', { max: maxDays })}</LockedRow>
          )}
        </Box>
        <SettingOutcome error={error} />
      </DialogContent>
      <DialogActions sx={FULL_WIDTH_DIALOG_WRAP_GROWN.actionsSx}>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button onClick={handleCreate} variant="contained" disabled={!newPlan.name}>
          {t('common.create')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default NewPlanDialog;
