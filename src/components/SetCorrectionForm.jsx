import { useEffect, useId, useRef, useState } from 'react';
import { Alert, Box, Button, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import ButtonSpinner from './ButtonSpinner';
import TechniqueRow from './TechniqueRow';
import RepsConfirmDialog from './RepsConfirmDialog';
import { MAX_WEIGHT, isValidReps, repsNeedConfirm } from '../utils/focusSession';
import { fieldToKg, maxWeightInUnit, weightStepInUnit, weightToField, weightUnitLabel } from '../utils/weightUnit';

// Correzione di una serie: peso, ripetizioni e tecnica. È il modulo di due schermate: la finestra «Serie fatte» del Focus e la
// pagina di un allenamento salvato nello Storico. Non conosce nessuna delle due: come appare lo decide chi lo usa, con `appearance`.
//
// `set` = { weight (kg, testo), reps, intensity_technique }: il peso parte dai kg salvati nell'unità dell'utente; se non si
// tocca il campo i kg restano quelli salvati. `showTechnique`: la scelta della tecnica compare solo nelle serie allenanti e con lo
// strumento acceso; senza, la tecnica salvata resta com'è. `plannedSet`: la serie prevista dalla scheda, se c'è; la conferma delle
// ripetizioni alte (repsNeedConfirm) scatta con la sola soglia quando manca.
// Salvare (con la conferma, se serve) chiama onSave({ weight (kg, numero), reps (testo), intensity_technique }).
// `saving`: salvataggio in corso (il bottone è occupato, non spento: un bottone spento perde il fuoco); `error`: messaggio da
// mostrare nel modulo (role="alert"). `keyboard`: Invio in un campo salva ed Esc annulla. `heading`: cosa sta sopra i campi (di
// solito l'etichetta della riga). `explainReps`: sotto le ripetizioni non valide compare il motivo.
//
// `appearance` (tutto facoltativo; senza, i campi e i bottoni sono quelli del tema): rootSx (il contenitore), fieldSx (i due campi),
// cancelSx e saveSx (i bottoni), rowSx e actionsSx (la riga dei campi e quella dei bottoni), techniqueMinCellRem (larghezza minima
// in rem di una cella della tecnica, vedi TechniqueRow), techniqueCellSx(selected) (le celle della tecnica: senza, restano senza bordo né segno della
// scelta, quindi chi mostra la tecnica la passa sempre), confirm = { rootSx, paperSx, titleSx, actionsSx, cancelSx, confirmSx } (la conferma
// delle ripetizioni: le props di components/RepsConfirmDialog).
export default function SetCorrectionForm({
  groupName, set, weightUnit, showTechnique, plannedSet = null, appearance = {}, heading = null, explainReps = false,
  onSave, onCancel, saving = false, error = '', keyboard = false,
}) {
  const { t } = useTranslation();
  const repsHintId = useId();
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
  const repsOk = isValidReps(reps);
  const valid = weightKg !== null && repsOk;
  const repsHint = explainReps && !repsOk;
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

  return (
    <Box role="group" aria-label={groupName} aria-busy={saving || undefined} onKeyDown={onKeyDown} sx={{ py: 1.5, ...appearance.rootSx }}>
      {heading}
      <Box sx={{ display: 'flex', gap: 1.5, mb: repsHint ? 0.5 : 2, ...appearance.rowSx }}>
        <TextField label={t('record.weight', { unit: weightUnitLabel(weightUnit) })} type="number" value={weight} onChange={(e) => setWeight(e.target.value)}
          fullWidth inputRef={weightRef} sx={appearance.fieldSx}
          inputProps={{ step: weightStepInUnit(weightUnit), min: 0, max: maxWeightInUnit(MAX_WEIGHT, weightUnit), inputMode: 'decimal' }} />
        <TextField label={t('record.reps')} value={reps} onChange={(e) => setReps(e.target.value)} onFocus={(e) => e.target.select()}
          fullWidth sx={appearance.fieldSx} error={repsHint}
          inputProps={{ inputMode: 'numeric', pattern: '[0-9]*', 'aria-describedby': repsHint ? repsHintId : undefined }} />
      </Box>
      {repsHint && <Box id={repsHintId} sx={{ color: 'error.main', fontSize: '1rem', mb: 2 }}>{t('history.set_edit.reps_invalid')}</Box>}
      {showTechnique && <TechniqueRow value={technique} onChange={setTechnique} columns={2} cellSx={appearance.techniqueCellSx} minCellRem={appearance.techniqueMinCellRem} />}
      {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'flex-end', ...appearance.actionsSx }}>
        <Button onClick={onCancel} disabled={saving} sx={appearance.cancelSx}>{t('common.cancel')}</Button>
        {/* Occupato ma non spento: il fuoco resta sul bottone e dopo un errore si riprova da lì */}
        <Button variant="contained" onClick={save} disabled={!valid} aria-disabled={saving || undefined} aria-busy={saving || undefined}
          sx={{ ...appearance.saveSx, '&[aria-disabled="true"]': { opacity: 0.5 } }}
          startIcon={saving ? <ButtonSpinner size={16} /> : null}>
          {t('common.save')}
        </Button>
      </Box>
      <RepsConfirmDialog open={confirmOpen} reps={reps} onClose={() => setConfirmOpen(false)} onConfirm={commit} {...appearance.confirm} />
    </Box>
  );
}
