import { useRef, useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogContentText } from '@mui/material';
import { useTranslation } from 'react-i18next';
import ButtonSpinner from '../../components/ButtonSpinner';
import DialogTitleWithClose from '../../components/DialogTitleWithClose';
import { SHRINK_DIALOG_WRAP } from '../../theme/dialogActionsWrap';
import { NEUTRAL_OUTLINED } from '../../utils/buttonStyles';

// Scelta sull'obiettivo settimanale prima di aggiungere un giorno alla scheda attiva di chi non ha scelto un numero:
// `choice` = { from, to } (l'obiettivo di oggi e quello con il giorno in più). Le due risposte aggiungono il giorno;
// la X, Esc e il clic fuori lo chiudono senza aggiungere niente. `onAdd(keepGoal)` restituisce true se il server ha
// accettato: allora la finestra si chiude, altrimenti resta aperta (l'errore è già a schermo). Con la richiesta in
// corso tutto è bloccato: la X non chiude e le due risposte sono spente.
const AddDayGoalDialog = ({ open, choice, onClose, onAdd }) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(null); // 'raise' | 'keep' | null
  const busy = useRef(false);

  const handleAdd = async (keepGoal) => {
    if (busy.current) return;
    busy.current = true;
    setLoading(keepGoal ? 'keep' : 'raise');
    try {
      if (await onAdd(keepGoal)) onClose();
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
