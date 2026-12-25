import { useRef, useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogContentText } from '@mui/material';
import { useTranslation } from 'react-i18next';
import ButtonSpinner from '../../components/ButtonSpinner';
import DialogTitleWithClose from '../../components/DialogTitleWithClose';
import SettingOutcome from '../../components/SettingOutcome';
import { SHRINK_DIALOG_WRAP } from '../../theme/dialogActionsWrap';
import { NEUTRAL_OUTLINED } from '../../utils/buttonStyles';

// Scelta sull'obiettivo settimanale prima di aggiungere un giorno alla scheda attiva di chi non ha scelto un numero:
// `choice` = { from, to } (l'obiettivo di oggi e quello con il giorno in più). Le due risposte aggiungono il giorno;
// la X, Esc e il clic fuori lo chiudono senza aggiungere niente. `onAdd(keepGoal, onError)` restituisce true se il server
// ha accettato: allora la finestra si chiude, altrimenti resta aperta e l'errore si legge qui dentro (regione `alert` sotto il
// testo: con la finestra aperta il resto della pagina è nascosto ai lettori di schermo, la notifica della pagina non verrebbe
// letta). L'errore si svuota a ogni invio, prima della richiesta (uno uguale al precedente viene riletto), e a ogni apertura.
// Con la richiesta in corso tutto è bloccato: la X non chiude e le due risposte sono spente.
const AddDayGoalDialog = ({ open, choice, onClose, onAdd }) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(null); // 'raise' | 'keep' | null
  const busy = useRef(false);
  const [error, setError] = useState('');

  // A ogni apertura l'errore di prima non resta, durante il render e non in un effetto
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setError('');
  }

  const handleAdd = async (keepGoal) => {
    if (busy.current) return;
    busy.current = true;
    setLoading(keepGoal ? 'keep' : 'raise');
    setError('');
    try {
      if (await onAdd(keepGoal, setError)) onClose();
    } finally {
      busy.current = false;
      setLoading(null);
    }
  };

  const blocked = loading !== null;

  return (
    <Dialog
      open={open}
      onClose={() => !blocked && onClose()}
      sx={SHRINK_DIALOG_WRAP.rootSx}
      PaperProps={{ sx: SHRINK_DIALOG_WRAP.paperSx }}
      aria-labelledby="add-day-goal-title"
      aria-describedby="add-day-goal-description"
    >
      <DialogTitleWithClose id="add-day-goal-title" onClose={onClose} blocked={blocked}>{t('plans.add_day_goal.title')}</DialogTitleWithClose>
      <DialogContent>
        <DialogContentText id="add-day-goal-description" sx={{ color: 'text.primary' }}>
          {choice && t('plans.add_day_goal.text', choice)}
        </DialogContentText>
        <SettingOutcome error={error} />
      </DialogContent>
      <DialogActions sx={SHRINK_DIALOG_WRAP.actionsSx}>
        <Button
          variant="outlined"
          onClick={() => handleAdd(true)}
          disabled={blocked}
          startIcon={loading === 'keep' ? <ButtonSpinner /> : undefined}
          sx={{ ...NEUTRAL_OUTLINED, minHeight: 44, fontWeight: 600 }}
        >
          {choice && t('plans.add_day_goal.keep', choice)}
        </Button>
        <Button
          variant="contained"
          onClick={() => handleAdd(false)}
          disabled={blocked}
          startIcon={loading === 'raise' ? <ButtonSpinner /> : undefined}
          sx={{ minHeight: 44, fontWeight: 600 }}
        >
          {choice && t('plans.add_day_goal.raise', choice)}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default AddDayGoalDialog;
