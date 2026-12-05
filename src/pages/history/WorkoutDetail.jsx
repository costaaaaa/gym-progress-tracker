import { useEffect, useRef, useState } from 'react';
import { Box, ButtonBase, Typography, Alert } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { radius } from '../../theme/radius';
import { formatSetText } from '../../i18n/format';
import { techniqueLabel } from '../../i18n/labels';
import { isWorkingSet } from '../../utils/workoutMetrics';
import WarmupBadge from '../../components/WarmupBadge';
import SetCorrectionForm from '../../components/SetCorrectionForm';

// Determina il formato dei dati e organizza gli esercizi di un allenamento in modo uniforme
// (ex helper interno di WorkoutDetailDialog: il backend restituisce righe storiche in due forme
// diverse — array `sets` oppure campi flat weight/reps/set_number — da normalizzare qui).
const organizeExercises = (exercises) => {
  if (!Array.isArray(exercises)) return [];

  return exercises.map((exercise, index) => {
    const exerciseCopy = JSON.parse(JSON.stringify(exercise));

    exerciseCopy.id = exercise.exercise_id ||
      (exercise.name ? `temp-${exercise.name.toLowerCase().replace(/\s+/g, '-')}` : `unknown-${index}`);
    exerciseCopy.name = exercise.exercise_name || exercise.name || 'Esercizio senza nome';

    if (!exerciseCopy.sets) {
      exerciseCopy.sets = [{
        set_number: exercise.set_number || 1,
        weight: exercise.weight || 0,
        reps: exercise.reps || 0,
        intensity_technique: exercise.intensity_technique || null
      }];
    }

    return exerciseCopy;
  });
};

// Dettaglio esercizi di un allenamento (ex contenuto di WorkoutDetailDialog): note, esercizi, serie, riscaldamento,
// tecnica. Riceve l'allenamento e l'unità di peso con cui scrivere le serie. Con `onCorrectSet(setId, valori)` (che risponde
// { ok } o { error }) ogni serie con un `id` si tocca e si corregge, una alla volta, col modulo della finestra «Serie fatte» del
// Focus; `techniqueOn` dice se nel modulo si sceglie la tecnica. Senza `onCorrectSet` è di sola lettura, e le righe senza `id`
// (forma vecchia) restano testo.
const WorkoutDetail = ({ workout, weightUnit, onCorrectSet, techniqueOn = false }) => {
  const { t } = useTranslation();
  const exercises = organizeExercises(workout.exercises);
  const hasExercises = exercises.length > 0;
  const [editing, setEditing] = useState(null); // id della serie col modulo aperto
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [returnTo, setReturnTo] = useState(null); // id della serie che riprende il fuoco quando il modulo si chiude
  const rowRefs = useRef({});
  const busy = useRef(false);

  useEffect(() => {
    if (returnTo === null || editing !== null) return;
    rowRefs.current[returnTo]?.focus();
    setReturnTo(null);
  }, [returnTo, editing]);

  const open = (id) => {
    if (busy.current) return;
    setEditing(id);
    setError('');
    setMessage('');
  };
  const close = (id) => {
    setEditing(null);
    setError('');
    setReturnTo(id);
  };
  const save = async (id, changes) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError('');
    const result = await onCorrectSet(id, changes);
    busy.current = false;
    setSaving(false);
    if (result.ok) {
      close(id);
      setMessage(t('focus.edit_set.done'));
    } else {
      setError(result.error);
    }
  };
  const correctable = (set) => !!onCorrectSet && set.id != null;
  const anyCorrectable = exercises.some((exercise) => exercise.sets.some(correctable));

  return (
    <Box sx={{ px: 2.5, pb: 2.5, pt: 0.5 }}>
      {workout.notes && (
        <Box sx={{ mb: 2 }}>
          <Typography sx={{ fontSize: 16, fontWeight: 700, letterSpacing: '0.05em', color: 'text.secondary', mb: 0.5 }}>
            {t('history.notes_caps')}
          </Typography>
          <Box sx={{
            bgcolor: 'background.subtle',
            borderRadius: radius.md, p: 1.5,
          }}>
            <Typography sx={{ fontSize: 16 }}>{workout.notes}</Typography>
          </Box>
        </Box>
      )}

      {anyCorrectable && (
        <Typography sx={{ fontSize: 16, color: 'text.secondary', mb: 1.5 }}>{t('focus.done_sets.help')}</Typography>
      )}

      {!hasExercises ? (
        <Alert severity="info">{t('history.no_detail_workout')}</Alert>
      ) : (
        exercises.map((exercise, index) => (
          <Box key={exercise.id + '-' + index} sx={{ mb: index < exercises.length - 1 ? 2 : 0 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, mb: 1 }}>
              <Typography sx={{ fontWeight: 700, fontSize: 16 }}>{exercise.name}</Typography>
              <Box sx={{
                border: '1px solid', borderColor: 'divider', borderRadius: radius.sm,
                px: 1.25, py: 0.4, fontSize: 16, fontWeight: 600, color: 'text.secondary', flexShrink: 0,
              }}>
                {t('history.sets_count', { count: exercise.sets.filter(isWorkingSet).length })}
              </Box>
            </Box>
            {exercise.sets.length > 0 ? (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                {exercise.sets.map((set, idx) => {
                  const setLabel = set.is_warmup ? t('record.warmup_aria', { n: idx + 1 }) : t('focus.set_n', { n: idx + 1 });
                  const rowSx = {
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1.5,
                    bgcolor: 'background.subtle',
                    borderRadius: radius.sm, px: 1.75, py: 1,
                  };
                  const content = (
                    <>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                        <Typography sx={{ fontSize: 16, color: 'text.secondary' }}>{t('focus.set_n', { n: idx + 1 })}</Typography>
                        {set.is_warmup && <WarmupBadge sx={{ fontSize: 16 }} />}
                      </Box>
                      <Box sx={{ textAlign: 'right' }}>
                        <Typography sx={{ fontSize: 16, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{formatSetText(set.weight, set.reps, weightUnit)}</Typography>
                        {set.intensity_technique && (
                          <Typography sx={{ fontSize: 16, color: 'text.secondary' }}>{techniqueLabel(set.intensity_technique)}</Typography>
                        )}
                      </Box>
                    </>
                  );
                  if (!correctable(set)) return <Box key={idx} sx={rowSx}>{content}</Box>;
                  if (editing === set.id) {
                    return (
                      <SetCorrectionForm
                        key={idx}
                        look="app"
                        keyboard
                        groupName={t('focus.edit_set.group', { name: `${exercise.name}, ${setLabel}` })}
                        set={{ weight: String(parseFloat(set.weight)), reps: String(set.reps), intensity_technique: set.intensity_technique }}
                        weightUnit={weightUnit}
                        showTechnique={!set.is_warmup && techniqueOn}
                        saving={saving}
                        error={error}
                        onSave={(changes) => save(set.id, changes)}
                        onCancel={() => close(set.id)}
                      />
                    );
                  }
                  const text = formatSetText(set.weight, set.reps, weightUnit) + (set.intensity_technique ? `, ${techniqueLabel(set.intensity_technique)}` : '');
                  return (
                    <ButtonBase
                      key={idx}
                      onClick={() => open(set.id)}
                      ref={(el) => { rowRefs.current[set.id] = el; }}
                      aria-label={t('focus.edit_set.open_aria', { exercise: exercise.name, name: setLabel, text })}
                      sx={{ ...rowSx, width: '100%', minHeight: 44, textAlign: 'left' }}
                    >
                      {content}
                    </ButtonBase>
                  );
                })}
                {exercise.notes && (
                  <Typography sx={{ fontSize: 16, color: 'text.secondary', fontStyle: 'italic' }}>{t('history.exercise_notes', { notes: exercise.notes })}</Typography>
                )}
              </Box>
            ) : (
              <Alert severity="warning">{t('history.no_detail_exercise')}</Alert>
            )}
          </Box>
        ))
      )}
      {/* Sempre nel DOM, ma vuoto non occupa spazio */}
      <Typography role="status" sx={{ fontSize: 16, color: 'text.secondary', mt: message ? 1.5 : 0 }}>{message}</Typography>
    </Box>
  );
};

export default WorkoutDetail;
