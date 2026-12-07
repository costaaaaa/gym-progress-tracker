import { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { Close as CloseIcon, Search as SearchIcon } from '@mui/icons-material';
import { rankExerciseMatches } from '../utils/exerciseCatalog';
import { API_BASE_URL } from '../config';
import { personalLabel } from '../api/exercises';
import { Trans, useTranslation } from 'react-i18next';
import { muscleLabel, equipmentName } from '../i18n/labels';
import { compactForm, plannedOf, targetLabel } from '../utils/plannedSets';
import { addedPlannedSets } from '../utils/focusSession';
import { radius } from '../theme/radius';
import { FIELD_INPUT_PADDING_Y } from '../theme/fieldHeight';
import { FULL_WIDTH_DIALOG_WRAP } from '../theme/dialogActionsWrap';
import { fieldCellInRow, CELL_WITH_RULER, FIELD_IN_CELL, RULER_SX } from '../theme/fieldInRow';

const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '');
const ALL = '__all__';
// L'etichetta di un campo si taglia con l'ellissi se è più larga del campo (è sopra il campo, a 14 px, peso 600: ThemeModeContext,
// MuiInputLabel). Ogni campo sta in una cella con un elemento nascosto con il testo della sua etichetta, nella stessa lingua e con lo
// stesso carattere: la cella non scende sotto quella larghezza. I tre campi hanno la stessa base (3,75 rem, 60 px) e si dividono lo
// spazio in parti uguali finché le etichette stanno; solo dove una parte sarebbe più stretta del suo testo la cella prende il testo, e se
// i tre non ci stanno in fila l'ultimo va a capo. (theme/fieldInRow.js)
const FIELD_CELL_SX = { ...fieldCellInRow(3.75), ...CELL_WITH_RULER };
const LABEL_RULER_SX = (theme) => ({ ...RULER_SX, ...theme.typography.body1, fontSize: '14px', fontWeight: 600 });

// Un campo con la sua cella e l'elemento nascosto con il testo dell'etichetta
const FieldWithRuler = ({ label, ...props }) => (
  <Box sx={FIELD_CELL_SX}>
    <TextField label={label} size="small" sx={FIELD_IN_CELL} {...props} />
    <Box component="span" aria-hidden="true" sx={LABEL_RULER_SX}>{label}</Box>
  </Box>
);

// Valori di partenza dell'aggiunta: la forma compatta dell'esercizio corrente, se ha un target fisso (non a cedimento)
const startValues = (exercise) => {
  const form = compactForm(plannedOf(exercise));
  if (!form || form.target.to_failure) return { sets: '3', reps: '10' };
  return { sets: String(form.sets), reps: targetLabel(form.target) };
};

// Catalogo caricato una volta per pagina: il picker si riapre spesso durante l'allenamento
let catalogCache = null;

// Scelta di un esercizio durante il Focus Mode.
// mode 'swap': cambia l'esercizio corrente (es. cavi occupati → manubri), parte
// dal suo gruppo muscolare. mode 'add': aggiunge un esercizio alla sessione, con
// serie/ripetizioni/recupero e la posizione, "subito dopo" o "alla fine".
// onPick(catalogEx, { planned_sets, rest, position: 'next' | 'end' })
const FocusExercisePicker = ({ open, mode, currentExercise, onClose, onPick }) => {
  const { t } = useTranslation();
  const [catalog, setCatalog] = useState(catalogCache || []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState(ALL);
  const [selected, setSelected] = useState(null);
  const [sets, setSets] = useState('3');
  const [reps, setReps] = useState('10');
  const [rest, setRest] = useState('90');
  const [position, setPosition] = useState('next');

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelected(null);
    setError('');
    setGroup(mode === 'swap' && currentExercise?.muscle_group ? capitalize(currentExercise.muscle_group) : ALL);
    const start = startValues(currentExercise);
    setSets(start.sets);
    setReps(start.reps);
    setRest(String(currentExercise?.rest ?? 90));
    setPosition('next');

    if (catalogCache) return;
    setLoading(true);
    fetch(`${API_BASE_URL}api/exercise/read_all.php`, { method: 'GET', credentials: 'include' })
      .then((res) => res.json())
      .then((data) => {
        catalogCache = Array.isArray(data?.records) ? data.records : [];
        setCatalog(catalogCache);
      })
      .catch(() => setError(t('picker.load_error')))
      .finally(() => setLoading(false));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(
    () => [...new Set(catalog.map((ex) => capitalize(ex.muscle_group)).filter(Boolean))].sort(),
    [catalog]
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const candidates = catalog
      .filter((ex) => !(mode === 'swap' && String(ex.id) === String(currentExercise?.exercise_id)))
      // Con una ricerca si cerca in tutto il catalogo, senza filtro per gruppo
      .filter((ex) => q || group === ALL || capitalize(ex.muscle_group) === group);
    // Senza ricerca per nome; con una ricerca per pertinenza e poi per nome
    return q ? rankExerciseMatches(candidates, query) : candidates.sort((a, b) => a.name.localeCompare(b.name));
  }, [catalog, query, group, mode, currentExercise]);

  const handleSelect = (ex) => {
    if (mode === 'swap') {
      onPick(ex, {});
      return;
    }
    setSelected(ex);
  };

  const plannedSets = addedPlannedSets(sets, reps);
  const canAdd = selected && plannedSets !== null;

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: radius.xxl, ...FULL_WIDTH_DIALOG_WRAP.paperSx } }}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pr: 1 }}>
        {mode === 'swap' ? t('picker.swap_title') : t('picker.add_title')}
        <IconButton onClick={onClose} aria-label={t('common.close')} size="small" sx={{ flexShrink: 0 }}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent dividers>
        {mode === 'swap' && currentExercise && (
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
            <Trans i18nKey="picker.instead_of" values={{ name: currentExercise.exercise_name }} components={{ b: <strong /> }} />
          </Typography>
        )}

        {selected ? (
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>{selected.name}</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {[muscleLabel(selected.muscle_group), equipmentName(selected.equipment)].filter(Boolean).join(' · ')}
            </Typography>
            {/* I tre campi stanno in fila finché c'è posto (3,75 rem l'uno: a 320 px a dimensione normale ci stanno), poi vanno a capo */}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mt: 2 }}>
              <FieldWithRuler label={t('picker.sets')} value={sets} onChange={(e) => setSets(e.target.value)} inputProps={{ inputMode: 'numeric' }} />
              <FieldWithRuler label={t('picker.reps')} value={reps} onChange={(e) => setReps(e.target.value)} />
              <FieldWithRuler label={t('picker.rest')} value={rest} onChange={(e) => setRest(e.target.value)} inputProps={{ inputMode: 'numeric' }} />
            </Box>
            <ToggleButtonGroup exclusive fullWidth size="small" value={position}
              onChange={(_, v) => v && setPosition(v)} sx={{ mt: 2 }}>
              <ToggleButton value="next">{t('picker.next')}</ToggleButton>
              <ToggleButton value="end">{t('picker.end')}</ToggleButton>
            </ToggleButtonGroup>
          </Box>
        ) : (
          <>
            <TextField
              fullWidth size="small" placeholder={t('picker.search')} inputProps={{ 'aria-label': t('picker.search') }} value={query}
              // Un a capo incollato non è parte del nome: «panca\npiana» cerca come «panca piana»
              onChange={(e) => setQuery(e.target.value.replace(/\s*[\r\n]+\s*/g, ' '))}
              // Un campo di più righe, perché il suggerimento («Cerca un esercizio») col testo ingrandito va a capo invece di tagliarsi;
              // Invio non va a capo: la ricerca è una riga sola. A 100% l'altezza non cambia: il padding verticale è quello dei campi
              // del tema (il multiline lo mette sulla radice) e l'icona (24px, più alta della riga di testo di 23px) ha margini negativi
              multiline onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
              InputProps={{ startAdornment: <SearchIcon sx={{ mr: 1, my: '-0.5px', color: 'text.secondary' }} /> }}
              sx={{ mb: 1.5, '& .MuiOutlinedInput-root': { paddingTop: FIELD_INPUT_PADDING_Y, paddingBottom: FIELD_INPUT_PADDING_Y } }}
            />
            {!query.trim() && (
              <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mb: 1.5 }}>
                {[ALL, ...groups].map((g) => (
                  <Chip key={g} label={g === ALL ? t('picker.all') : muscleLabel(g)} size="small"
                    color={group === g ? 'primary' : 'default'}
                    variant={group === g ? 'filled' : 'outlined'}
                    onClick={() => setGroup(g)} />
                ))}
              </Box>
            )}
            {loading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress size={28} /></Box>
            ) : error ? (
              <Typography variant="body2" color="error">{error}</Typography>
            ) : (
              <List dense sx={{ maxHeight: 360, overflowY: 'auto' }}>
                {results.map((ex) => (
                  <ListItemButton key={ex.id} onClick={() => handleSelect(ex)} sx={{ borderRadius: radius.sm }}>
                    <ListItemText
                      primary={ex.name}
                      secondary={[muscleLabel(ex.muscle_group), equipmentName(ex.equipment), personalLabel(ex)].filter(Boolean).join(' · ')}
                    />
                  </ListItemButton>
                ))}
                {results.length === 0 && (
                  <Typography variant="body2" sx={{ color: 'text.secondary', py: 2, textAlign: 'center' }}>
                    {t('picker.none_found')}
                  </Typography>
                )}
              </List>
            )}
          </>
        )}
      </DialogContent>
      {selected && (
        <DialogActions sx={FULL_WIDTH_DIALOG_WRAP.actionsSx}>
          <Button onClick={() => setSelected(null)}>{t('picker.back')}</Button>
          <Button variant="contained" disabled={!canAdd}
            onClick={() => onPick(selected, {
              planned_sets: plannedSets,
              rest,
              position,
            })}>
            {t('picker.add')}
          </Button>
        </DialogActions>
      )}
    </Dialog>
  );
};

export default FocusExercisePicker;
