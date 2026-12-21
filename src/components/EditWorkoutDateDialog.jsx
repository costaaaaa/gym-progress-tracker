import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Box,
  Typography
} from '@mui/material';
import { format, subDays } from 'date-fns';
import { API_BASE_URL } from '../config';
import { requestErrorText } from '../utils/requestError';
import { formatDate } from '../i18n/format';
import { achievementLabel } from '../i18n/labels';
import { isClockString, clockDay } from '../utils/calendarDay';
import { isoClock, differentZone, zoneCity } from '../utils/workoutTime';
import ButtonSpinner from './ButtonSpinner';
import DialogTitleWithClose from './DialogTitleWithClose';
import { FULL_WIDTH_DIALOG_WRAP_GROWN } from '../theme/dialogActionsWrap';

// Codici d'errore di update_date.php → testo tradotto (il message del server è solo in italiano)
const ERROR_KEYS = {
  missing_data: 'history.date.required',
  invalid_date: 'history.date.error_invalid',
  future_date: 'history.date.error_future',
  target_too_old: 'history.date.error_target_too_old',
  source_too_old: 'history.date.too_old',
  not_found: 'history.date.error_not_found',
};

const EditWorkoutDateDialog = ({ open, onClose, workout, onUpdateSuccess, weightUnit, showLevels = true }) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [newDate, setNewDate] = useState('');
  const [originalDate, setOriginalDate] = useState('');
  const [preview, setPreview] = useState(null); // cosa cambia spostando, dall'anteprima del server
  // Il server sposta solo dentro gli ultimi 30 giorni (stringhe yyyy-MM-dd: si confrontano come testo)
  const minDate = format(subDays(new Date(), 30), 'yyyy-MM-dd');
  const maxDate = format(new Date(), 'yyyy-MM-dd');

  // Reinizializza la data quando cambia il workout
  useEffect(() => {
    if (workout) {
      // `date` è l'orologio del luogo: il giorno è quello scritto, non quello del browser
      if (isClockString(workout.date)) {
        const day = clockDay(workout.date);
        setNewDate(day);
        setOriginalDate(day);
      } else {
        console.warn("Data non valida, uso la data corrente");
        setNewDate(format(new Date(), 'yyyy-MM-dd'));
        setError(t('history.date.invalid_original'));
      }
    }
  }, [workout, t]);

  // Alla scelta di una data nuova il server dice cosa cambierebbe (streak, XP, achievement).
  // Ogni anteprima è una transazione con lock sul server: si chiede solo a scelta ferma e si annulla la precedente.
  useEffect(() => {
    setPreview(null);
    if (!open || !workout || !newDate || newDate === originalDate || newDate < minDate || newDate > maxDate) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`${API_BASE_URL}api/workout_history/update_date.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: workout.id, new_date: newDate, preview: true }),
        credentials: 'include',
        signal: controller.signal
      })
        .then(response => (response.ok ? response.json() : null))
        .then(data => { if (!controller.signal.aborted && data?.success) setPreview(data); })
        .catch(() => {});
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, workout, newDate, originalDate, minDate, maxDate]);

  const handleDateChange = (e) => {
    setNewDate(e.target.value);
    setError(''); // Puliamo eventuali errori quando l'utente modifica la data
  };

  const handleSubmit = async () => {
    if (!newDate) {
      setError(t('history.date.required'));
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_BASE_URL}api/workout_history/update_date.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: workout.id,
          new_date: newDate
        }),
        credentials: 'include'
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        // Il giorno scelto è già arrivato qui ma non nel luogo dell'allenamento: il server lo conta nel suo fuso
        if (data.code === 'future_date' && differentZone(workout.time_zone)) {
          throw new Error(t('history.date.error_future_zone', {
            city: zoneCity(workout.time_zone), date: formatDate(newDate, { day: 'numeric', month: 'long' }),
          }));
        }
        throw new Error(t(ERROR_KEYS[data.code] ?? 'history.date.error'));
      }

      // new_date è un ISO con offset: l'orologio scritto è la data dell'allenamento (nel suo fuso), l'ISO è l'istante
      onUpdateSuccess(workout.id, {
        date: isoClock(data.new_date) ?? newDate,
        started_at: data.started_at,
        time_zone: data.time_zone,
      });
      onClose();
    } catch (error) {
      console.error("Errore nell'aggiornamento della data:", error);
      setError(requestErrorText(error, t, t('history.date.error')));
    } finally {
      setLoading(false);
    }
  };

  // Se non c'è un workout selezionato, non mostriamo il dialog
  if (!workout) return null;

  return (
    <Dialog open={open} onClose={() => !loading && onClose()} maxWidth="sm" fullWidth PaperProps={{ sx: FULL_WIDTH_DIALOG_WRAP_GROWN.paperSx }}>
      <DialogTitleWithClose onClose={onClose} blocked={loading}>{t('history.date.title')}</DialogTitleWithClose>
      <DialogContent>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
          <Typography variant="body1">
            {t('history.date.current')} {
              isClockString(workout.date)
                ? formatDate(workout.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
                : (workout.date || t('history.date.unavailable'))
            }
          </Typography>
          <TextField
            label={t('history.date.new')}
            type="date"
            value={newDate}
            onChange={handleDateChange}
            fullWidth
            inputProps={{ min: minDate, max: maxDate }}
          />
          {/* Punti, streak e traguardi sono del modulo Livelli: non attivo = non si mostrano */}
          {showLevels && preview?.xp_delta > 0 && (
            <Typography variant="body2">{t('history.date.gain_xp', { xp: preview.xp_delta })}</Typography>
          )}
          {showLevels && preview?.xp_delta < 0 && (
            <Typography variant="body2">{t('history.date.lose_xp', { xp: -preview.xp_delta })}</Typography>
          )}
          {showLevels && preview && preview.streak_before !== preview.streak_after && (
            <Typography variant="body2">{t('history.streak_change', { from: preview.streak_before, to: preview.streak_after })}</Typography>
          )}
          {(showLevels ? (preview?.achievements_unlocked ?? []) : []).map(key => (
            <Typography key={key} variant="body2">{t('history.date.gain_achievement', { label: achievementLabel(key, undefined, weightUnit) })}</Typography>
          ))}
          {(showLevels ? (preview?.achievements_removed ?? []) : []).map(key => (
            <Typography key={key} variant="body2">{t('history.delete.lose_achievement', { label: achievementLabel(key, undefined, weightUnit) })}</Typography>
          ))}
          {workout.health_written && (
            <Typography variant="body2">{t('history.date.health_note')}</Typography>
          )}
          {error && (
            <Typography color="error" variant="body2">
              {error}
            </Typography>
          )}
        </Box>
      </DialogContent>
      <DialogActions sx={FULL_WIDTH_DIALOG_WRAP_GROWN.actionsSx}>
        <Button onClick={onClose} disabled={loading}>
          {t('common.cancel')}
        </Button>
        <Button 
          onClick={handleSubmit} 
          variant="contained" 
          disabled={loading || !newDate}
          startIcon={loading ? <ButtonSpinner /> : null}
        >
          {loading ? t('history.date.saving') : t('common.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default EditWorkoutDateDialog; 