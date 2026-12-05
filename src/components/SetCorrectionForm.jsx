import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import ButtonSpinner from './ButtonSpinner';
import { useFocusColors } from '../pages/focus/useFocusColors';
import { focusFieldSx } from '../pages/focus/focusField';
import TechniqueRow from '../pages/focus/TechniqueRow';
import RepsConfirmDialog from '../pages/focus/RepsConfirmDialog';
import { MAX_WEIGHT, isValidReps, repsNeedConfirm } from '../utils/focusSession';
import { fieldToKg, maxWeightInUnit, weightStepInUnit, weightToField, weightUnitLabel } from '../utils/weightUnit';

// Correzione di una serie: peso, ripetizioni e tecnica. È il modulo di due schermate: la finestra «Serie fatte» del Focus
// (`look="focus"`: i campi grandi e i colori del Focus) e la pagina di un allenamento salvato nello Storico (`look="app"`:
// i campi e i bottoni del tema dell'app).
//
// `set` = { weight (kg, testo), reps, intensity_technique }: il peso parte dai kg salvati nell'unità dell'utente; se non si
// tocca il campo i kg restano quelli salvati (in libbre niente arrotondamenti di andata e ritorno). `showTechnique`: la scelta
// della tecnica compare solo nelle serie allenanti e con lo strumento acceso; senza, la tecnica salvata resta com'è.
// `plannedSet`: la serie prevista dalla scheda, se c'è; la conferma delle ripetizioni alte (repsNeedConfirm) scatta con la
// sola soglia quando manca.
// Salvare (con la conferma, se serve) chiama onSave({ weight (kg, numero), reps (testo), intensity_technique }).
// `saving`: salvataggio in corso (il bottone è occupato); `error`: messaggio da mostrare nel modulo (role="alert").
// `keyboard`: Invio in un campo salva ed Esc annulla.
export default function SetCorrectionForm({
  groupName, set, weightUnit, showTechnique, plannedSet = null, look = 'app',
  onSave, onCancel, saving = false, error = '', keyboard = false,
}) {
  const { t } = useTranslation();
  const { colors } = useFocusColors();
  const isFocus = look === 'focus';
  const [origin] = useState(() => {
    const text = weightToField(String(set.weight), weightUnit);
    return { text, kg: String(set.weight) };
  });
  const [weight, setWeight] = useState(origin.text);
  const [reps, setReps] = useState(String(set.reps));
  const [technique, setTechnique] = useState(set.intensity_technique || '');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const weightRef = useRef(null);
  useEffect(() => { weightRef.current?.focus(); }, []);

  const weightKg = fieldToKg(weight, weightUnit, MAX_WEIGHT, origin);
  const valid = weightKg !== null && isValidReps(reps);
  const commit = () => {
    setConfirmOpen(false);
    onSave({ weight: weightKg, reps, intensity_technique: technique });
  };
  const save = () => {
    if (!valid || saving) return;
    if (repsNeedConfirm(reps, plannedSet)) setConfirmOpen(true);
    else commit();
  };
  // Il tasto arriva anche dalla conferma delle ripetizioni (React lo porta oltre il portale): solo quelli dei campi del modulo
  const onKeyDown = (e) => {
    if (!keyboard || confirmOpen || !e.currentTarget.contains(e.target)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      onCancel();
    } else if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault();
      save();
    }
  };

  const fieldSx = isFocus ? focusFieldSx(colors, '1.1rem') : undefined;
  const cancelSx = isFocus ? { color: colors.textSecondary, minHeight: 44 } : { color: 'text.secondary', minHeight: 44, fontSize: 16 };
  const saveSx = isFocus
    ? { minHeight: 44, bgcolor: colors.primary, color: colors.primaryContrast, boxShadow: 'none', '&:hover': { bgcolor: colors.primaryDark, boxShadow: 'none' },
      '&:disabled': { bgcolor: colors.bgElevated, color: colors.textSecondary } }
    : { minHeight: 44, fontSize: 16 };
  return (
    <Box role="group" aria-label={groupName} aria-busy={saving || undefined} onKeyDown={onKeyDown} sx={{ py: 1.5 }}>
      <Box sx={{ display: 'flex', gap: 1.5, mb: 2 }}>
        <TextField label={t('record.weight', { unit: weightUnitLabel(weightUnit) })} type="number" value={weight} onChange={(e) => setWeight(e.target.value)}
          fullWidth inputRef={weightRef} sx={fieldSx}
          inputProps={{ step: weightStepInUnit(weightUnit), min: 0, max: maxWeightInUnit(MAX_WEIGHT, weightUnit), inputMode: 'decimal' }} />
        <TextField label={t('record.reps')} value={reps} onChange={(e) => setReps(e.target.value)} onFocus={(e) => e.target.select()}
          fullWidth sx={fieldSx} inputProps={{ inputMode: 'numeric', pattern: '[0-9]*' }} />
      </Box>
      {showTechnique && <TechniqueRow value={technique} onChange={setTechnique} columns={2} />}
      {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
        <Button onClick={onCancel} disabled={saving} sx={cancelSx}>{t('common.cancel')}</Button>
        <Button variant="contained" onClick={save} disabled={!valid || saving} sx={saveSx}
          startIcon={saving ? <ButtonSpinner size={16} /> : null}>
          {t('common.save')}
        </Button>
      </Box>
      <RepsConfirmDialog open={confirmOpen} reps={reps} onClose={() => setConfirmOpen(false)} onConfirm={commit} />
    </Box>
  );
}
