import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, Chip, CircularProgress, Dialog, DialogActions, DialogContent,
  MenuItem, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ConfirmDialog from '../ConfirmDialog';
import { adminExerciseAction, errorMessage, listAdminExercises } from '../../api/exercises';
import { rankExerciseMatches } from '../../utils/exerciseCatalog';
import { equipmentName } from '../../i18n/labels';
import { primaryMuscleOptions } from '../../utils/muscleRules';
import { TITLE_FONT_FAMILY } from '../../utils/fonts';
import { FULL_WIDTH_DIALOG_WRAP_GROWN } from '../../theme/dialogActionsWrap';
import DialogTitleWithClose from '../DialogTitleWithClose';
import { ADMIN_CARD_SX, NARROW_FILTER } from '../../theme/adminNarrow';

const STATUS_LABELS = { pending: 'In attesa', approved: 'Approvati', rejected: 'Rifiutati' };

const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

// Nuovo esercizio ufficiale (exercise = null) o modifica di nome, nome inglese, gruppo muscolare e attrezzo
const ExerciseFormDialog = ({ open, exercise, muscleGroups, equipment, onClose, onSaved }) => {
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [muscleGroup, setMuscleGroup] = useState('');
  const [primaryMuscle, setPrimaryMuscle] = useState('');
  const [equipmentValue, setEquipmentValue] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(exercise?.name || '');
      setNameEn(exercise?.name_en || '');
      setMuscleGroup(exercise?.muscle_group || '');
      setPrimaryMuscle(exercise?.primary_muscle || '');
      setEquipmentValue(exercise?.equipment || '');
      setError('');
    }
  }, [open, exercise]);

  const handleGroupChange = (value) => {
    setMuscleGroup(value);
    if (value === 'glutei') {
      setPrimaryMuscle((prev) => (primaryMuscleOptions(value).includes(prev) ? prev : 'glutei'));
    } else {
      setPrimaryMuscle('');
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const fields = {
      name: name.trim(), name_en: nameEn.trim(), muscle_group: muscleGroup, equipment: equipmentValue,
      ...(primaryMuscle ? { primary_muscle: primaryMuscle } : {}),
    };
    const res = exercise
      ? await adminExerciseAction('update', { id: exercise.id, ...fields })
      : await adminExerciseAction('create', fields);
    setSaving(false);
    if (!res.ok) {
      setError(errorMessage(res));
      return;
    }
    onSaved();
  };

  const primaryMuscleChoices = primaryMuscleOptions(muscleGroup);

  return (
    <Dialog open={open} onClose={() => !saving && onClose()} maxWidth="xs" fullWidth PaperProps={{ sx: FULL_WIDTH_DIALOG_WRAP_GROWN.paperSx }}>
      <Box component="form" onSubmit={submit}>
        <DialogTitleWithClose onClose={onClose} blocked={saving} sx={{ fontFamily: TITLE_FONT_FAMILY, fontWeight: 700 }}>
          {exercise ? 'Modifica esercizio' : 'Nuovo esercizio ufficiale'}
        </DialogTitleWithClose>
        <DialogContent>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <TextField
            label="Nome"
            value={name}
            onChange={(e) => setName(e.target.value)}
            inputProps={{ maxLength: 60 }}
            fullWidth
            required
            autoFocus
            margin="dense"
          />
          <TextField
            label="Nome inglese"
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            inputProps={{ maxLength: 60 }}
            fullWidth
            margin="dense"
          />
          <TextField select label="Gruppo muscolare" value={muscleGroup} onChange={(e) => handleGroupChange(e.target.value)}
            fullWidth required margin="dense">
            {muscleGroups.map((g) => <MenuItem key={g} value={g}>{capitalize(g)}</MenuItem>)}
          </TextField>
          {primaryMuscleChoices && (
            <TextField select label="Muscolo principale" value={primaryMuscle} onChange={(e) => setPrimaryMuscle(e.target.value)}
              fullWidth required margin="dense">
              {primaryMuscleChoices.map((m) => <MenuItem key={m} value={m}>{capitalize(m)}</MenuItem>)}
            </TextField>
          )}
          <TextField select label="Attrezzo" value={equipmentValue} onChange={(e) => setEquipmentValue(e.target.value)}
            fullWidth margin="dense">
            <MenuItem value=""><em>Nessuno</em></MenuItem>
            {equipment.map((q) => <MenuItem key={q} value={q}>{equipmentName(q)}</MenuItem>)}
          </TextField>
          {!exercise && (
            <Typography sx={{ fontSize: '0.8125rem', color: 'text.secondary', mt: 1.5 }}>
              Entra subito nel catalogo di tutti gli utenti.
            </Typography>
          )}
        </DialogContent>
        <DialogActions sx={FULL_WIDTH_DIALOG_WRAP_GROWN.actionsSx}>
          <Button onClick={onClose} disabled={saving}>Annulla</Button>
          <Button type="submit" variant="contained"
            disabled={saving || !name.trim() || !muscleGroup || (muscleGroup === 'gambe' && !primaryMuscle)}>Salva</Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
};

// Coda di moderazione degli esercizi creati dagli utenti, più il catalogo approvato
const AdminExercises = () => {
  const [status, setStatus] = useState('pending');
  const [exercises, setExercises] = useState(null);
  const [muscleGroups, setMuscleGroups] = useState([]);
  const [equipment, setEquipment] = useState([]);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [form, setForm] = useState({ open: false, exercise: null });
  // L'esercizio resta anche a finestra chiusa, così il testo non si svuota durante la dissolvenza
  const [confirmDelete, setConfirmDelete] = useState({ open: false, exercise: null });

  const load = useCallback(async () => {
    setExercises(null);
    setError('');
    const res = await listAdminExercises(status);
    if (res.ok) {
      setExercises(res.data.exercises);
      setMuscleGroups(res.data.muscle_groups);
      setEquipment(res.data.equipment || []);
    } else {
      setExercises([]);
      setError(errorMessage(res, 'Impossibile caricare gli esercizi.'));
    }
  }, [status]);

  useEffect(() => { load(); }, [load]);

  const act = async (action, exercise) => {
    setBusyId(exercise.id);
    setError('');
    const res = await adminExerciseAction(action, { id: exercise.id });
    setBusyId(null);
    if (!res.ok) {
      setError(errorMessage(res));
      return;
    }
    setExercises((prev) => prev.filter((e) => e.id !== exercise.id));
  };

  const visible = rankExerciseMatches(exercises || [], filter);

  return (
    <Card sx={ADMIN_CARD_SX}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', mb: 2 }}>
        <Typography sx={{ fontFamily: TITLE_FONT_FAMILY, fontWeight: 700, fontSize: '1.125rem', overflowWrap: 'anywhere' }}>Esercizi</Typography>
        <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setForm({ open: true, exercise: null })}>
          Nuovo esercizio
        </Button>
      </Box>

      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 2 }}>
        <ToggleButtonGroup size="small" exclusive value={status} onChange={(_, v) => v && setStatus(v)} sx={{ [NARROW_FILTER]: { flexWrap: 'wrap' } }}>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <ToggleButton key={value} value={value}>{label}</ToggleButton>
          ))}
        </ToggleButtonGroup>
        <TextField size="small" placeholder="Cerca" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {exercises === null ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}><CircularProgress /></Box>
      ) : visible.length === 0 ? (
        <Typography sx={{ color: 'text.secondary', fontSize: '0.875rem' }}>
          {status === 'pending' ? 'Nessun esercizio in attesa.' : 'Nessun esercizio.'}
        </Typography>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {visible.map((e) => (
            <Box key={e.id} sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', py: 1, borderBottom: 1, borderColor: 'divider' }}>
              <Box sx={{ flex: 1, minWidth: 200 }}>
                <Typography sx={{ fontWeight: 600, wordBreak: 'break-word' }}>{e.name}</Typography>
                {e.name_en && (
                  <Typography sx={{ fontSize: '0.8125rem', color: 'text.secondary', wordBreak: 'break-word' }}>{e.name_en}</Typography>
                )}
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', mt: 0.5 }}>
                  <Chip label={capitalize(e.muscle_group)} size="small" />
                  {e.equipment && <Chip label={equipmentName(e.equipment)} size="small" variant="outlined" />}
                  <Typography sx={{ fontSize: '0.75rem', color: 'text.secondary' }}>
                    {e.merged_into ? `unito in «${e.merged_into_name}»` : e.created_by_username ? `da ${e.created_by_username}` : 'catalogo'} · usato {e.uses} {e.uses === 1 ? 'volta' : 'volte'}
                  </Typography>
                </Box>
                {e.similar?.length > 0 && (
                  <Typography sx={{ fontSize: '0.8125rem', color: 'warning.dark', mt: 0.75 }}>
                    Simile a: {e.similar.map((s) => `${s.name} (${s.muscle_group})`).join(' · ')}
                  </Typography>
                )}
              </Box>
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                {status !== 'approved' && !e.merged_into && (
                  <Button size="small" variant="contained" disabled={busyId === e.id} onClick={() => act('approve', e)}>Approva</Button>
                )}
                {status === 'pending' && (
                  <Button size="small" disabled={busyId === e.id} onClick={() => act('reject', e)}>Rifiuta</Button>
                )}
                {!e.merged_into && (
                  <Button size="small" disabled={busyId === e.id} onClick={() => setForm({ open: true, exercise: e })}>Modifica</Button>
                )}
                <Button size="small" color="error" disabled={busyId === e.id || e.uses > 0}
                  title={e.uses > 0 ? 'È usato in schede o allenamenti' : undefined}
                  onClick={() => setConfirmDelete({ open: true, exercise: e })}>Elimina</Button>
              </Box>
            </Box>
          ))}
        </Box>
      )}

      <ConfirmDialog
        open={confirmDelete.open}
        title="Eliminare l'esercizio?"
        text={`Vuoi eliminare «${confirmDelete.exercise?.name}»?`}
        cta="Elimina"
        onConfirm={() => { setConfirmDelete((c) => ({ ...c, open: false })); act('delete', confirmDelete.exercise); }}
        onClose={() => setConfirmDelete((c) => ({ ...c, open: false }))}
      />

      <ExerciseFormDialog
        open={form.open}
        exercise={form.exercise}
        muscleGroups={muscleGroups}
        equipment={equipment}
        onClose={() => setForm({ open: false, exercise: null })}
        onSaved={() => { setForm({ open: false, exercise: null }); load(); }}
      />
    </Card>
  );
};

export default AdminExercises;
