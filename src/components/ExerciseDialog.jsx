import { useState, useEffect, useRef } from 'react';
import {
  Dialog,
  DialogContent,
  DialogActions,
  TextField,
  Button,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Box,
  CircularProgress,
  Autocomplete,
  Typography,
  Chip,
  Alert,
  Link
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { API_BASE_URL } from '../config';
import DialogTitleWithClose from './DialogTitleWithClose';
import LoadError from './LoadError';
import { requestErrorText } from '../utils/requestError';
import { createExercise, errorMessage, findSimilarExercises, personalLabel } from '../api/exercises';
import { isEmptyCatalogResponse, rankExerciseMatches } from '../utils/exerciseCatalog';
import { primaryMuscleOptions } from '../utils/muscleRules';
import { useTranslation } from 'react-i18next';
import { muscleLabel, equipmentName } from '../i18n/labels';
import PlannedSetsEditor from './PlannedSetsEditor';
import ButtonSpinner from './ButtonSpinner';
import { plansPath } from '../i18n/paths';
import { FULL_WIDTH_DIALOG_WRAP_GROWN } from '../theme/dialogActionsWrap';
import FieldFitToText from './FieldFitToText';
import WrapPlaceholderField from './WrapPlaceholderField';
import { FOCUS_RING } from '../theme/focusRing';

// Il segnaposto del campo del nuovo esercizio: il carattere del campo (corpo del tema) e i 14 px di rientro per lato; al massimo largo
// quanto il contenuto della finestra (il contenitore è la finestra, 100cqw; il contenuto ha 24 px di margine per lato)
const PLACEHOLDER_RULER_SX = (theme) => ({ ...theme.typography.body1, boxSizing: 'border-box', px: '14px' });
const PLACEHOLDER_MAX_WIDTH = 'calc(100cqw - 48px)';

// Helper per rendere maiuscola la prima lettera
const capitalize = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '';

// plansLink: piano Gratis, il rifiuto per il limite degli esercizi personali porta anche al confronto dei piani
const ExerciseDialog = ({ open, onClose, onAdd, dayIndex, plansLink = false }) => {
  const { t, i18n } = useTranslation();
  const [exercise, setExercise] = useState({
    name: '',
    rest: '90',
    notes: '',
    muscleGroup: ''
  });
  const [plannedSets, setPlannedSets] = useState(null);

  // Stato per gli esercizi caricati dal database
  const [allExercises, setAllExercises] = useState([]);
  const [availableMuscleGroups, setAvailableMuscleGroups] = useState([]);
  const [exercises, setExercises] = useState([]);
  const [equipmentFilter, setEquipmentFilter] = useState('');
  const [loadingExercises, setLoadingExercises] = useState(false);
  // L'errore dell'ultima lettura dell'elenco (null = nessuno): il testo si sceglie al render, nella lingua di quel momento
  const [loadError, setLoadError] = useState(null);
  const groupSlotRef = useRef(null);
  // Numero dell'ultima lettura dell'elenco: la risposta di una lettura superata (riaperta la finestra, «Riprova») si scarta
  const readRef = useRef(0);
  const [inputValue, setInputValue] = useState('');
  const [newName, setNewName] = useState('');
  const [newPrimaryMuscle, setNewPrimaryMuscle] = useState('');
  const [creating, setCreating] = useState(false);
  // Rifiuto della creazione: messaggio del server e suo codice, sempre insieme (null = nessun errore)
  const [createError, setCreateError] = useState(null);
  const [suggestions, setSuggestions] = useState([]);

  // Carica tutti gli esercizi quando il dialog viene aperto per estrarre i gruppi muscolari
  useEffect(() => {
    if (open) {
      fetchAllExercises();
    }
    // Chiusa la finestra (o smontata), la lettura in corso è superata
    return () => { readRef.current += 1; };
  }, [open]);

  // "Forse cercavi": esercizi con un nome simile a quello da creare, chiesti al server mentre si scrive
  useEffect(() => {
    const name = newName.trim();
    if (name.length < 3) {
      setSuggestions([]);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const res = await findSimilarExercises(name);
      if (!cancelled) setSuggestions(res.ok ? res.data.records : []);
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [newName]);

  // Filtra gli esercizi quando cambia il gruppo muscolare selezionato
  useEffect(() => {
    if (exercise.muscleGroup && allExercises.length > 0) {
      const filtered = allExercises.filter(ex => 
        capitalize(ex.muscle_group) === exercise.muscleGroup
      );
      setExercises(filtered);
    } else {
      setExercises([]);
    }
  }, [exercise.muscleGroup, allExercises]);

  // Attrezzi presenti nel gruppo scelto, per il filtro
  const groupEquipment = [...new Set(exercises.map(ex => ex.equipment).filter(Boolean))];

  // «Riprova» sparisce durante la lettura: prima il fuoco passa al riquadro della scelta del gruppo, che non sparisce. Nel browser la
  // trappola del fuoco del Dialog lo riporterebbe comunque dentro la finestra, ma sul contenitore della finestra; così arriva vicino
  // al contenuto, su un riquadro con un nome.
  const retry = () => {
    groupSlotRef.current?.focus();
    fetchAllExercises();
  };

  // Funzione per caricare tutti gli esercizi dal database
  const fetchAllExercises = async () => {
    const read = ++readRef.current;
    setLoadingExercises(true);
    try {
      const response = await fetch(`${API_BASE_URL}api/exercise/read_all.php`, {
        method: 'GET',
        credentials: 'include'
      });
      
      const data = await response.json();
      if (read !== readRef.current) return;
      
      // Il 404 del catalogo vuoto è un elenco vuoto, non un errore (come in useAllExercises)
      const records = response.ok && Array.isArray(data?.records) ? data.records : isEmptyCatalogResponse(response, data) ? [] : null;
      if (records) {
        setAllExercises(records);
        
        // Estraiamo i gruppi muscolari univoci e formattiamoli
        const groups = [...new Set(records.map(ex => capitalize(ex.muscle_group)))]
          .filter(Boolean)
          .sort();
        
        setAvailableMuscleGroups(groups);
        setLoadError(null);
      } else {
        // Un errore del server (o una risposta senza elenco) non è «nessun esercizio»: si dice, con «Riprova»
        throw new Error(data?.message);
      }
    } catch (error) {
      if (read !== readRef.current) return;
      console.error('Errore nel caricamento degli esercizi:', error);
      setLoadError(error);
      setAllExercises([]);
      setAvailableMuscleGroups([]);
    } finally {
      if (read === readRef.current) setLoadingExercises(false);
    }
  };

  const handleMuscleGroupChange = (e) => {
    setExercise(prev => ({ ...prev, muscleGroup: e.target.value, name: '', id: undefined }));
    setEquipmentFilter('');
    setNewName('');
    setNewPrimaryMuscle('');
    setCreateError(null);
  };

  // Gestione dell'autocomplete per il nome dell'esercizio
  const handleExerciseChange = (event, newValue) => {
    if (newValue) {
      setExercise(prev => ({
        ...prev,
        name: newValue.name,
        id: newValue.id // Questo è l'ID originale dalla tabella gym_exercises
      }));
      setNewName('');
    }
  };

  const handleInputChange = (event, newInputValue, reason) => {
    setInputValue(newInputValue);
    // Quello che si cerca precompila "Non lo trovi? Crealo"
    if (reason === 'input') setNewName(newInputValue);
    setCreateError(null);
  };

  // Esercizio personale nel gruppo scelto. Se esiste già (409 duplicate) si seleziona quello.
  // "Gambe" non ha un default: il muscolo principale va scelto (backend/lib/muscle_rules.php).
  const typedName = newName.trim();
  const requiresPrimaryMuscle = exercise.muscleGroup === 'Gambe';
  const canCreate = typedName.length >= 2 && !creating && (!requiresPrimaryMuscle || newPrimaryMuscle);

  const handleCreate = async () => {
    setCreating(true);
    setCreateError(null);
    const res = await createExercise(typedName, exercise.muscleGroup, requiresPrimaryMuscle ? newPrimaryMuscle : undefined);
    setCreating(false);
    const created = res.data?.exercise;
    // 409 duplicate: esiste già (anche con maiuscole diverse o in un altro gruppo), lo si seleziona
    if (!created || !(res.ok || res.data?.code === 'duplicate')) {
      setCreateError({ message: errorMessage(res), code: res.data?.code || '' });
      return;
    }
    setAllExercises(prev => prev.some(ex => ex.id === created.id) ? prev : [...prev, created]);
    setExercise(prev => ({
      ...prev,
      muscleGroup: capitalize(created.muscle_group),
      name: created.name,
      id: created.id
    }));
    setInputValue(created.name);
    setNewName('');
    setNewPrimaryMuscle('');
  };

  // Sceglie un esercizio proposto da "Forse cercavi", anche se è in un altro gruppo muscolare
  const handleSuggestion = (suggestion) => {
    const known = allExercises.find(ex => String(ex.id) === String(suggestion.id));
    const chosen = known || suggestion;
    if (!known) setAllExercises(prev => [...prev, suggestion]);
    setExercise(prev => ({
      ...prev,
      muscleGroup: capitalize(chosen.muscle_group),
      name: chosen.name,
      id: chosen.id
    }));
    setInputValue(chosen.name);
    setNewName('');
    setNewPrimaryMuscle('');
    setCreateError(null);
  };

  const handleSubmit = () => {
    onAdd(dayIndex, { ...exercise, planned_sets: plannedSets });
    setExercise({
      name: '',
      rest: '90',
      notes: '',
      muscleGroup: ''
    });
    setPlannedSets(null);
    setInputValue('');
    setNewName('');
    setNewPrimaryMuscle('');
    setCreateError(null);
    onClose();
  };

  const newPlaceholder = t('exercise_dialog.new_placeholder', { group: muscleLabel(exercise.muscleGroup).toLowerCase() });

  const intInRange = (value, min, max) => /^\d+$/.test(String(value)) && Number(value) >= min && Number(value) <= max;
  const isValid = Boolean(
    exercise.name &&
    exercise.muscleGroup &&
    plannedSets &&
    intInRange(exercise.rest, 0, 3600)
  );

  // L'elenco non c'è ancora (prima lettura, o «Riprova» dopo un errore): l'indicatore al posto della scelta del gruppo
  const listPending = loadingExercises && (loadError !== null || availableMuscleGroups.length === 0);
  const loadingBox = (
    <Box display="flex" alignItems="center" justifyContent="center" p={2}>
      <CircularProgress size={24} sx={{ mr: 1 }} />
      <Typography variant="body2">{t('exercise_dialog.loading')}</Typography>
    </Box>
  );

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth PaperProps={{ sx: FULL_WIDTH_DIALOG_WRAP_GROWN.paperSx }}>
      <DialogTitleWithClose onClose={onClose}>{t('exercise_dialog.title')}</DialogTitleWithClose>
      <DialogContent>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
          <Box ref={groupSlotRef} role="group" aria-label={t('exercise_dialog.muscle_group')} tabIndex={-1} sx={FOCUS_RING}>
          {listPending ? loadingBox : loadError ? (
            // I gruppi muscolari vengono dall'elenco: finché non arriva non si sceglie né si crea un esercizio
            <LoadError message={requestErrorText(loadError, t, t('picker.load_error'))} onRetry={retry} />
          ) : (
          <FormControl fullWidth>
            <InputLabel id="exercise-muscle-group-label">{t('exercise_dialog.muscle_group')}</InputLabel>
            <Select
              labelId="exercise-muscle-group-label"
              name="muscleGroup"
              value={exercise.muscleGroup}
              label={t('exercise_dialog.muscle_group')}
              onChange={handleMuscleGroupChange}
            >
              {availableMuscleGroups.map((group) => (
                <MenuItem key={group} value={group}>
                  {muscleLabel(group)}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          )}
          </Box>
          
          {exercise.muscleGroup && !loadingExercises && groupEquipment.length > 1 && (
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Chip
                label={t('exercise_dialog.all_equipment')}
                size="small"
                color={equipmentFilter ? 'default' : 'primary'}
                onClick={() => setEquipmentFilter('')}
              />
              {groupEquipment.map(eq => (
                <Chip
                  key={eq}
                  label={equipmentName(eq)}
                  size="small"
                  color={equipmentFilter === eq ? 'primary' : 'default'}
                  onClick={() => setEquipmentFilter(eq)}
                />
              ))}
            </Box>
          )}

          {exercise.muscleGroup && !loadError && !listPending && (
            loadingExercises ? loadingBox : (
              <Autocomplete
                value={exercises.find(ex => ex.name === exercise.name) || null}
                onChange={handleExerciseChange}
                inputValue={inputValue}
                onInputChange={handleInputChange}
                options={exercises.filter(ex => !equipmentFilter || ex.equipment === equipmentFilter || ex.id === exercise.id)}
                filterOptions={(options, { inputValue: typed }) => rankExerciseMatches(options, typed)}
                getOptionLabel={(option) => option.name}
                isOptionEqualToValue={(option, value) => option.id === value.id}
                renderOption={(props, option) => {
                  const { key, ...optionProps } = props;
                  const label = personalLabel(option);
                  return (
                    <Box component="li" key={key} {...optionProps} sx={{ display: 'flex', gap: 1, justifyContent: 'space-between' }}>
                      <span>{option.name}</span>
                      {label && <Chip label={label} size="small" variant="outlined" />}
                    </Box>
                  );
                }}
                renderInput={(params) => (
                  <TextField 
                    {...params} 
                    label={t('exercise_dialog.name')} 
                    fullWidth
                    helperText={personalLabel(exercises.find(ex => ex.id === exercise.id)) || ''}
                  />
                )}
                noOptionsText={t('exercise_dialog.no_options')}
                fullWidth
              />
            )
          )}

          {exercise.muscleGroup && !loadingExercises && !loadError && (
            <Box>
              <Typography sx={{ fontSize: '0.875rem', fontWeight: 600, mb: 1 }}>{t('exercise_dialog.not_found')}</Typography>
              {/* Il campo non scende sotto la larghezza del suo segnaposto (FieldFitToText): se non ci sta con «Crea» accanto, va sopra a tutta
                  larghezza e «Crea» sotto; il segnaposto va a capo solo tra le parole */}
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                <FieldFitToText text={newPlaceholder} basis={0} rulerSx={PLACEHOLDER_RULER_SX} maxTextWidth={PLACEHOLDER_MAX_WIDTH}>
                  <WrapPlaceholderField
                    size="small"
                    value={newName}
                    onChange={(e) => { setNewName(e.target.value); setCreateError(null); }}
                    onKeyDown={(e) => { if (e.key === 'Enter' && canCreate) handleCreate(); }}
                    placeholder={newPlaceholder}
                    inputProps={{ maxLength: 60 }}
                  />
                </FieldFitToText>
                <Button
                  variant="outlined"
                  sx={{ px: 1 }}
                  startIcon={creating ? <ButtonSpinner size={16} /> : <AddIcon />}
                  onClick={handleCreate}
                  disabled={!canCreate}
                >
                  {t('common.create')}
                </Button>
              </Box>
              {requiresPrimaryMuscle && (
                <FormControl fullWidth size="small" sx={{ mt: 1 }}>
                  <InputLabel id="exercise-primary-muscle-label">{t('exercise_dialog.primary_muscle')}</InputLabel>
                  <Select
                    labelId="exercise-primary-muscle-label"
                    name="primaryMuscle"
                    value={newPrimaryMuscle}
                    label={t('exercise_dialog.primary_muscle')}
                    onChange={(e) => { setNewPrimaryMuscle(e.target.value); setCreateError(null); }}
                  >
                    {primaryMuscleOptions(exercise.muscleGroup).map((m) => (
                      <MenuItem key={m} value={m}>{muscleLabel(m)}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
              )}
              {suggestions.length > 0 && (
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', mt: 1 }}>
                  <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{t('exercise_dialog.maybe')}</Typography>
                  {suggestions.map(s => (
                    <Chip
                      key={s.id}
                      label={`${s.name} · ${muscleLabel(s.muscle_group)}`}
                      size="small"
                      color="primary"
                      variant="outlined"
                      onClick={() => handleSuggestion(s)}
                    />
                  ))}
                </Box>
              )}
              <Typography sx={{ fontSize: '0.75rem', color: 'text.secondary', mt: 0.5 }}>
                {t('exercise_dialog.private_note')}
              </Typography>
            </Box>
          )}
          {createError && (
            <Alert severity="error">
              {createError.message}
              {plansLink && createError.code === 'too_many_exercises' && (
                <Link href={plansPath(i18n.language)} color="inherit" underline="always"
                  sx={{ display: 'flex', alignItems: 'center', minHeight: 44, fontWeight: 600 }}>
                  {t('plans.compare')}
                </Link>
              )}
            </Alert>
          )}
          
          <PlannedSetsEditor onChange={setPlannedSets} />

          <Box sx={{ display: 'flex', gap: 2 }}>
            <TextField
              name="rest"
              label={t('exercise_dialog.rest')}
              required
              type="number"
              inputProps={{ min: 0, max: 3600, step: 1 }}
              fullWidth
              value={exercise.rest}
              onChange={(e) => setExercise({ ...exercise, rest: e.target.value })}
              sx={{
                '& input::-webkit-outer-spin-button, & input::-webkit-inner-spin-button': {
                  display: 'none',
                },
                '& input[type=number]': {
                  MozAppearance: 'textfield',
                },
              }}
            />
          </Box>
          
          <TextField
            margin="dense"
            label={t('exercise_dialog.notes')}
            multiline
            rows={3}
            fullWidth
            value={exercise.notes || ''}
            onChange={(e) => setExercise({ ...exercise, notes: e.target.value })}
          />
        </Box>
      </DialogContent>
      <DialogActions sx={FULL_WIDTH_DIALOG_WRAP_GROWN.actionsSx}>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button 
          onClick={handleSubmit} 
          variant="contained" 
          disabled={!isValid || loadError !== null}
        >
          {t('exercise_dialog.add')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ExerciseDialog;