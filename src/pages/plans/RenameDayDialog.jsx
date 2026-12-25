import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import ButtonSpinner from '../../components/ButtonSpinner';
import DialogTitleWithClose from '../../components/DialogTitleWithClose';
import SettingOutcome from '../../components/SettingOutcome';
import { FULL_WIDTH_DIALOG_WRAP_GROWN } from '../../theme/dialogActionsWrap';
import { DAY_NAME_MAX_LENGTH } from '../../utils/dayName';

// Il nome di un giorno di scheda. `day` resta valorizzato finché la finestra si è chiusa del tutto (`onExited`, a
// dissolvenza finita); a ogni apertura il campo riparte dal nome del giorno, già selezionato. `onSave(giorno, nome)`
// riceve in più `onError(testo)` e restituisce true se il server ha accettato: allora la finestra si chiude; se no resta
// aperta, con il nome scritto, e l'errore si legge qui dentro (regione `alert` sotto il campo: con la finestra aperta il resto
// della pagina è nascosto ai lettori di schermo, la notifica della pagina non verrebbe letta). L'errore si svuota a ogni
// invio, prima della richiesta (uno uguale al precedente viene riletto), e a ogni apertura. Il nome uguale a quello di
// prima chiude senza richiesta; vuoto o di soli spazi non parte.
// Con la richiesta in corso tutto è bloccato: i pulsanti, la X, Esc, lo sfondo e il campo (di sola lettura, per non
// perdere il fuoco).
const RenameDayDialog = ({ open, day, onClose, onSave, onExited }) => {
  const { t } = useTranslation();
  const [name, setName] = useState(day?.name ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // A ogni apertura il campo riparte dal giorno e l'errore di prima non resta, durante il render e non in un effetto
  const [last, setLast] = useState({ day, open });
  if (day !== last.day || open !== last.open) {
    setLast({ day, open });
    if (open) {
      setName(day?.name ?? '');
      setError('');
    }
  }

  const handleSave = async () => {
    const cleaned = name.trim();
    if (!cleaned || !day || saving) return;
    if (cleaned === day.name) {
      onClose();
      return;
    }

    setSaving(true);
    setError('');
    try {
      if (await onSave(day, cleaned, setError)) onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (event) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    handleSave();
  };

  return (
    <Dialog
      open={open}
      onClose={() => !saving && onClose()}
      maxWidth="sm"
      fullWidth
      PaperProps={{ sx: FULL_WIDTH_DIALOG_WRAP_GROWN.paperSx }}
      TransitionProps={{ onExited }}
    >
      <DialogTitleWithClose onClose={onClose} blocked={saving}>{t('plans.rename_day.title')}</DialogTitleWithClose>
      <DialogContent>
        <TextField
          autoFocus
          label={t('plans.rename_day.field')}
          type="text"
          fullWidth
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={(e) => e.target.select()}
          inputProps={{ maxLength: DAY_NAME_MAX_LENGTH, readOnly: saving }}
          sx={{ mt: 1 }}
        />
        <SettingOutcome error={error} />
      </DialogContent>
      <DialogActions sx={FULL_WIDTH_DIALOG_WRAP_GROWN.actionsSx}>
        <Button onClick={onClose} disabled={saving}>{t('common.cancel')}</Button>
        <Button
          onClick={handleSave}
          variant="contained"
          disabled={!name || saving}
          startIcon={saving ? <ButtonSpinner /> : null}
        >
          {saving ? t('plans.saving') : t('common.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default RenameDayDialog;
