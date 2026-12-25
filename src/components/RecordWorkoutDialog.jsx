import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogActions,
  Button,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  TextField,
  Box,
  Typography,
  List,
  ListItem,
  ListItemText,
  Divider,
  Alert,
  IconButton,
  Collapse,
  FormControlLabel,
  Checkbox
} from '@mui/material';
import InfoIcon from '@mui/icons-material/Info';
import { API_BASE_URL } from '../config';
import { requestErrorText } from '../utils/requestError';
import DialogTitleWithClose from './DialogTitleWithClose';
import { useAuth } from '../context/AuthContext';
import { FIELD_HEIGHT } from '../theme/fieldHeight';
import { track } from '../utils/analytics';
import { useTranslation } from 'react-i18next';
import { techniqueLabel } from '../i18n/labels';
import { techniqueChoices } from '../utils/intensityTechniques';
import {
  MAX_WEIGHT, newIdempotencyKey, isValidReps, repsNeedConfirm, withWarmupRule,
} from '../utils/focusSession';
import { initialSetRows, toggleWarmupRow, rowTarget, rowPlannedSet } from '../utils/manualEntryRows';
import { planSummary } from '../utils/plannedSets';
import { fieldToKg, maxWeightInUnit, weightStepInUnit, weightUnitLabel } from '../utils/weightUnit';
import { FULL_WIDTH_DIALOG_WRAP_GROWN, SHRINK_DIALOG_WRAP } from '../theme/dialogActionsWrap';
import { ALERT_ACTION_SX } from '../theme/alertAction';

const RecordWorkoutDialog = ({ open, onClose, activePlan }) => {
  const { t } = useTranslation();
  const { weightUnit } = useAuth();
  const [selectedDay, setSelectedDay] = useState('');
  const [exercises, setExercises] = useState([]);
  const [workoutData, setWorkoutData] = useState({});
  const [openNotes, setOpenNotes] = useState({});
  // Stessa chiave a ogni tentativo dello stesso allenamento (vedi newIdempotencyKey)
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const [repsError, setRepsError] = useState('');
  // Serie con ripetizioni insolite da confermare prima di salvare: { name, set, reps } o null
  const [unusualSet, setUnusualSet] = useState(null);

  const handleDayChange = (event) => {
    const dayId = event.target.value;
    setSelectedDay(dayId);
    setIdempotencyKey(newIdempotencyKey());
    const selectedDayData = activePlan.days.find(day => day.id === dayId);
    setExercises(selectedDayData ? selectedDayData.exercises : []);
    
    // Initialize workout data for each exercise with multiple sets
    const initialWorkoutData = {};
    if (selectedDayData && selectedDayData.exercises) {
      selectedDayData.exercises.forEach(exercise => {
        // Prima le righe del riscaldamento della scheda, poi le serie allenanti
        initialWorkoutData[exercise.id] = initialSetRows(exercise);
      });
    }
    setWorkoutData(initialWorkoutData);
    
    // Reset open notes state
    setOpenNotes({});
  };

  const handleWorkoutDataChange = (exerciseId, setIndex, field, value) => {
    setWorkoutData(prev => ({
      ...prev,
      [exerciseId]: prev[exerciseId].map((set, idx) =>
        idx === setIndex ? { ...set, [field]: value } : set
      )
    }));
  };

  // Attiva o disattiva il riscaldamento di una riga: le ripetizioni precompilate seguono la nuova posizione
  const handleWarmupToggle = (exercise, setIndex) => {
    setWorkoutData(prev => ({
      ...prev,
      [exercise.id]: toggleWarmupRow(prev[exercise.id], setIndex, exercise)
    }));
  };

  // Serie scritte (peso valido e ripetizioni presenti): quelle senza ripetizioni non sono state fatte
  const writtenSets = () => exercises.flatMap(exercise =>
    (workoutData[exercise.id] || [])
      .map((set, setIndex) => ({
        exercise, setIndex, reps: String(set.reps ?? '').trim(), weight: set.weight,
        planned: rowPlannedSet(workoutData[exercise.id], setIndex, exercise),
      }))
      .filter(set => fieldToKg(set.weight, weightUnit, MAX_WEIGHT) !== null && set.reps !== ''));

  const handleSave = () => {
    const written = writtenSets();
    const invalid = written.find(set => !isValidReps(set.reps));
    if (invalid) {
      setRepsError(t('record.invalid_reps', { exercise: invalid.exercise.exercise_name, n: invalid.setIndex + 1 }));
      return;
    }
    setRepsError('');
    const unusual = written.find(set => repsNeedConfirm(set.reps, set.planned));
    if (unusual) {
      setUnusualSet({ reps: parseInt(unusual.reps, 10) });
      return;
    }
    handleSubmit();
  };

  const handleSubmit = async () => {
    setUnusualSet(null);
    try {
      // Modifica: filtriamo solo i set che sono stati compilati (hanno sia peso che ripetizioni)
      const workoutRecords = exercises.flatMap(exercise =>
        workoutData[exercise.id]
          .map((row, setIndex) => {
            const { intensity_technique, is_warmup } = withWarmupRule(row);
            return {
              exercise_id: exercise.exercise_id,
              exercise_name: exercise.exercise_name,
              weight: fieldToKg(row.weight, weightUnit, MAX_WEIGHT),
              reps: String(row.reps ?? '').trim(),
              intensity_technique,
              is_warmup,
              day_id: selectedDay,
              set_number: setIndex + 1
            };
          })
          // Filtriamo per includere solo le serie che hanno sia peso che ripetizioni
          .filter(set => set.weight !== null && set.reps && set.reps.toString().trim() !== '')
      );

      const response = await fetch(`${API_BASE_URL}api/workout/record_workout.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include', // Importante per inviare i cookie di sessione
        body: JSON.stringify({
          workout_records: workoutRecords,
          idempotency_key: idempotencyKey
        })
      });

      const responseData = await response.json();

      if (!response.ok) {
        throw new Error(responseData.message || t('record.save_error'));
      }

      // Il prossimo allenamento registrato da qui è un altro: chiave nuova
      setIdempotencyKey(newIdempotencyKey());
      if (!responseData.already_saved) {
        track('workout_saved');
        if (responseData.total_sessions === 1) track('first_workout');
      }

      onClose(true, null, { alreadySaved: !!responseData.already_saved }); // Close with success flag
    } catch (error) {
      console.error('Error recording workout:', error);
      onClose(false, requestErrorText(error, t));
    }
  };

  const isValid = () => {
    if (!selectedDay || exercises.length === 0) return false;
    
    // Verifica se c'è almeno una serie valida per almeno un esercizio
    // Una serie è valida se ha sia peso che ripetizioni
    const hasValidSets = exercises.some(exercise => {
      const sets = workoutData[exercise.id];
      if (!sets) return false;
      
      // Controlla se c'è almeno un set con entrambi i valori inseriti
      // Ora accettiamo anche ripetizioni in formato testo
      return sets.some(set => 
        fieldToKg(set.weight, weightUnit, MAX_WEIGHT) !== null &&
        (set.reps && set.reps.toString().trim() !== '')
      );
    });
    
    // Richiede solo che ci sia almeno una serie completa in totale
    return hasValidSets;
  };

  // Funzione per gestire la visualizzazione delle note
  const toggleNotes = (exerciseId) => {
    setOpenNotes(prev => ({
      ...prev,
      [exerciseId]: !prev[exerciseId]
    }));
  };

  // Funzione per determinare se le note sono troppo lunghe
  const isNotesTooLong = (notes) => {
    return notes && notes.length > 50;
  };

  // In riscaldamento la tecnica è vuota
  const shownTechnique = (row) => (row.is_warmup ? '' : (row.intensity_technique || ''));

  // Stesso nome per il combobox e per la lista aperta della Tecnica di ogni serie.
  const techniqueNameProps = (exercise, setIndex) => {
    const name = t('record.technique_aria', { exercise: exercise.exercise_name, n: setIndex + 1 });
    return { SelectDisplayProps: { 'aria-labelledby': undefined, 'aria-label': name }, MenuProps: { MenuListProps: { 'aria-label': name } } };
  };

  const closeWithoutSaving = () => onClose(false);
  const closeRepsConfirm = () => setUnusualSet(null);

  return (
    <Dialog open={open} onClose={closeWithoutSaving} maxWidth="sm" fullWidth PaperProps={{ sx: FULL_WIDTH_DIALOG_WRAP_GROWN.paperSx }}>
      <DialogTitleWithClose onClose={closeWithoutSaving}>{t('record.title')}</DialogTitleWithClose>
      <DialogContent>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, mt: 1 }}>
          <FormControl fullWidth>
            <InputLabel id="record-day-label">{t('record.select_day')}</InputLabel>
            <Select
              labelId="record-day-label"
              id="record-day"
              value={selectedDay}
              label={t('record.select_day')}
              onChange={handleDayChange}
            >
              {activePlan?.days?.map((day) => (
                <MenuItem key={day.id} value={day.id}>
                  {day.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {exercises.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 2 }}>
              {t('record.select_day_hint')}
            </Typography>
          )}

          {exercises.length > 0 && (
            <List sx={{ p: 0 }}>
              {exercises.map((exercise, index) => (
                <ListItem key={exercise.id} sx={{ flexDirection: 'column', alignItems: 'stretch', p: 0 }}>
                  {index > 0 && <Divider sx={{ my: 2.5 }} />}
                  <ListItemText
                    primary={
                      <Typography sx={{ fontWeight: 700, fontSize: '0.875rem', mb: 0.25 }}>
                        {exercise.exercise_name}
                      </Typography>
                    }
                    secondary={
                      <Box>
                        <Typography variant="body2" color="text.secondary">
                          {t('plans.plan_line', { summary: planSummary(exercise.planned_sets), rest: exercise.rest })}
                        </Typography>
                        {exercise.notes && (
                          <Box sx={{ mt: 1 }}>
                            {isNotesTooLong(exercise.notes) ? (
                              <Box>
                                <Box sx={{ display: 'flex', alignItems: 'center' }}>
                                  <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic', mr: 1 }}>
                                    {t('record.notes_truncated', { notes: exercise.notes.substring(0, 50) })}
                                  </Typography>
                                  <IconButton 
                                    size="small" 
                                    color="primary" 
                                    onClick={() => toggleNotes(exercise.id)}
                                    aria-label={t('record.show_notes')}
                                  >
                                    <InfoIcon fontSize="small" />
                                  </IconButton>
                                </Box>
                                <Collapse in={openNotes[exercise.id] || false}>
                                  <Alert 
                                    severity="info" 
                                    sx={{ ...ALERT_ACTION_SX, mt: 1 }}
                                    action={
                                      <IconButton
                                        aria-label={t('record.close')}
                                        color="inherit"
                                        size="small"
                                        onClick={() => toggleNotes(exercise.id)}
                                      >
                                        <InfoIcon fontSize="inherit" />
                                      </IconButton>
                                    }
                                  >
                                    {exercise.notes}
                                  </Alert>
                                </Collapse>
                              </Box>
                            ) : (
                              <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic' }}>
                                {t('record.notes', { notes: exercise.notes })}
                              </Typography>
                            )}
                          </Box>
                        )}
                      </Box>
                    }
                    secondaryTypographyProps={{ component: 'div' }}
                  />
                  <Box sx={{ mt: 2 }}>
                    {(workoutData[exercise.id] || []).map((row, setIndex, rows) => (
                      <Box key={setIndex} sx={{ display: 'flex', gap: 2, mb: 2 }}>
                        {/* "Serie N" in alto, all'altezza delle etichette dei campi accanto; la casella del
                            riscaldamento in basso, alta quanto i campi e quindi centrata su di loro */}
                        <Box sx={{ minWidth: 60, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                          <Typography variant="body2">{t('record.set', { n: setIndex + 1 })}</Typography>
                          <FormControlLabel
                            label={t('common.warmup_badge')}
                            slotProps={{ typography: { variant: 'caption' } }}
                            sx={{ m: 0, height: FIELD_HEIGHT }}
                            control={
                              <Checkbox
                                size="small"
                                sx={{ p: 0.5 }}
                                checked={!!row.is_warmup}
                                onChange={() => handleWarmupToggle(exercise, setIndex)}
                                inputProps={{ 'aria-label': t('record.warmup_aria', { n: setIndex + 1 }) }}
                              />
                            }
                          />
                        </Box>
                        <TextField
                          label={t('record.weight', { unit: weightUnitLabel(weightUnit) })}
                          type="number"
                          value={row.weight || ''}
                          onChange={(e) => handleWorkoutDataChange(exercise.id, setIndex, 'weight', e.target.value)}
                          inputProps={{ min: 0, max: maxWeightInUnit(MAX_WEIGHT, weightUnit), step: weightStepInUnit(weightUnit) }}
                          fullWidth
                          size="small"
                          sx={{
                            '& input::-webkit-outer-spin-button, & input::-webkit-inner-spin-button': {
                              display: 'none',
                            },
                            '& input[type=number]': {
                              MozAppearance: 'textfield',
                            },
                          }}
                        />
                        <TextField
                          label={t('record.reps')}
                          value={row.reps ?? ''}
                          // La scheda indica le ripetizioni per le sole righe che ora non sono riscaldamento
                          placeholder={rowTarget(rows, setIndex, exercise)}
                          inputProps={{ inputMode: 'numeric', pattern: '[0-9]*' }}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => handleWorkoutDataChange(exercise.id, setIndex, 'reps', e.target.value)}
                          fullWidth
                          size="small"
                        />
                        <FormControl fullWidth size="small">
                          <InputLabel>{t('record.technique')}</InputLabel>
                          <Select
                            {...techniqueNameProps(exercise, setIndex)}
                            disabled={!!row.is_warmup}
                            value={shownTechnique(row)}
                            label={t('record.technique')}
                            onChange={(e) => handleWorkoutDataChange(exercise.id, setIndex, 'intensity_technique', e.target.value)}
                          >
                            <MenuItem value=""><em>{t('record.no_technique')}</em></MenuItem>
                            {techniqueChoices(shownTechnique(row)).map(tech => (
                              <MenuItem key={tech} value={tech}>{techniqueLabel(tech)}</MenuItem>
                            ))}
                          </Select>
                        </FormControl>
                      </Box>
                    ))}
                  </Box>
                </ListItem>
              ))}
            </List>
          )}
        </Box>
        {repsError && <Alert severity="error" sx={{ mt: 2 }}>{repsError}</Alert>}
      </DialogContent>
      <DialogActions sx={FULL_WIDTH_DIALOG_WRAP_GROWN.actionsSx}>
        <Button onClick={closeWithoutSaving}>{t('common.cancel')}</Button>
        <Button 
          onClick={handleSave} 
          variant="contained" 
          disabled={!isValid()}
        >
          {t('common.save')}
        </Button>
      </DialogActions>

      <Dialog open={!!unusualSet} onClose={closeRepsConfirm} sx={SHRINK_DIALOG_WRAP.rootSx} PaperProps={{ sx: SHRINK_DIALOG_WRAP.paperSx }}>
        <DialogTitleWithClose onClose={closeRepsConfirm}>{t('record.confirm_reps', { reps: unusualSet?.reps })}</DialogTitleWithClose>
        <DialogActions sx={SHRINK_DIALOG_WRAP.actionsSx}>
          <Button onClick={closeRepsConfirm}>{t('record.fix')}</Button>
          <Button onClick={handleSubmit} variant="contained">{t('record.confirm_yes')}</Button>
        </DialogActions>
      </Dialog>
    </Dialog>
  );
};

export default RecordWorkoutDialog;