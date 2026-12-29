import { useRef, useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogContentText } from '@mui/material';
import { useTranslation } from 'react-i18next';
import ButtonSpinner from '../../components/ButtonSpinner';
import DialogTitleWithClose from '../../components/DialogTitleWithClose';
import SettingOutcome from '../../components/SettingOutcome';
import { SHRINK_DIALOG_WRAP } from '../../theme/dialogActionsWrap';
import goalChangeText from './goalChangeText';

// Conferma prima di attivare una scheda che cambia l'obiettivo settimanale automatico: `change` = { from, to, rises }
// (utils/weeklyGoal.js), la riga dice come cambia. «Annulla», la X, Esc e il clic fuori chiudono senza attivare niente.
// `onActivate(onError)` restituisce true se il server ha accettato: allora la finestra si chiude, altrimenti resta aperta e
// l'errore si legge qui dentro (regione `alert` sotto il testo: con la finestra aperta il resto della pagina è nascosto ai
// lettori di schermo, la notifica della pagina non verrebbe letta). L'errore si svuota a ogni invio, prima della richiesta, e a
// ogni apertura. Con la richiesta in corso tutto è bloccato: la X non chiude e i due pulsanti sono spenti.
const ActivatePlanGoalDialog = ({ open, change, onClose, onActivate }) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  const [error, setError] = useState('');

  // A ogni apertura l'errore di prima non resta, durante il render e non in un effetto
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setError('');
  }

  const handleActivate = async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError('');
    try {
      if (await onActivate(setError)) onClose();
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => !loading && onClose()}
      sx={SHRINK_DIALOG_WRAP.rootSx}
      PaperProps={{ sx: SHRINK_DIALOG_WRAP.paperSx }}
      aria-labelledby="activate-plan-goal-title"
      aria-describedby="activate-plan-goal-description"
    >
      <DialogTitleWithClose id="activate-plan-goal-title" onClose={onClose} blocked={loading}>{t('plans.activate_goal.title')}</DialogTitleWithClose>
      <DialogContent>
        <DialogContentText id="activate-plan-goal-description" sx={{ color: 'text.primary' }}>
          {change && goalChangeText(t, change)}
        </DialogContentText>
        <SettingOutcome error={error} />
      </DialogContent>
      <DialogActions sx={SHRINK_DIALOG_WRAP.actionsSx}>
        <Button onClick={onClose} color="primary" disabled={loading}>{t('common.cancel')}</Button>
        <Button
          variant="contained"
          onClick={handleActivate}
          disabled={loading}
          startIcon={loading ? <ButtonSpinner /> : undefined}
          sx={{ minHeight: 44, fontWeight: 600 }}
        >
          {t('plans.activate_goal.cta')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ActivatePlanGoalDialog;
