import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Grid, Snackbar, Typography } from '@mui/material';
import { useNavigate, useParams } from 'react-router-dom';
import BackArrow from '../../components/BackArrow';
import { useTranslation } from 'react-i18next';
import { usePageMeta } from '../../hooks/usePageMeta';
import { useSnackbarAboveBar } from '../../hooks/useSnackbarAboveBar';
import ExerciseDialog from '../../components/ExerciseDialog';
import LoadError from '../../components/LoadError';
import { requestErrorText } from '../../utils/requestError';
import { ACTIONS_ROW, DANGER_TEXT, NEUTRAL_OUTLINED, TITLE_ROW_BUTTON, flushTextButtonInActionsRowOnPage } from '../../utils/buttonStyles';
import ActiveBadge from './ActiveBadge';
import usePlans from './usePlans';
import useArrivalState from './useArrivalState';
import PlanDay from './PlanDay';
import ReadOnlyNotice, { readOnlyNoticeReason } from './ReadOnlyNotice';
import EditPlanDialog from './EditPlanDialog';
import DeletePlanDialog from './DeletePlanDialog';
import DeleteDayDialog from './DeleteDayDialog';
import AddDay from './AddDay';
import ActivatePlan from './ActivatePlan';
import useRenameDay from './useRenameDay';
import useMoveOnce from './useMoveOnce';
import DeleteExerciseDialog from './DeleteExerciseDialog';
import EditExerciseDialog from './EditExerciseDialog';

// Pagina di una scheda (/schede/:id): in lettura i giorni con tutti gli esercizi e «Inizia» per giorno; i comandi di
// modifica compaiono solo dopo «Modifica». Lo stato «Modifica» sta qui, non nell'indirizzo.
const PlanPage = () => {
  const { t } = useTranslation();
  const noticeSx = useSnackbarAboveBar();
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    workoutPlans, plansLoaded, plansError, reloadPlans, account, snackbar, closeSnackbar, notify, readGoalAfterDelete,
    readGoalBeforeAddDay, readGoalBeforeDeleteDay, readGoalBeforeActivate,
    updatePlan, activatePlan, deletePlan, addDay, renameDay, moveDay, deleteDay, addExercise, deleteExercise, updateExercise, moveExercise,
  } = usePlans();
  const { openRename, renameDialog } = useRenameDay(renameDay);
  const { moveDayOnce, moveExerciseOnce, busy: moving } = useMoveOnce(moveDay, moveExercise);
  const plan = workoutPlans.find((p) => String(p.id) === id);
  usePageMeta(plan?.name ?? t('nav.plans'), t('plans.meta.description'));

  // L'ingresso dopo la creazione porta con sé state.edit e l'avviso di riuscita: valgono una volta (useArrivalState)
  const { edit: enteredEditing } = useArrivalState(notify);
  const [editing, setEditing] = useState(enteredEditing);
  const focusDoneOnEntry = useRef(enteredEditing);
  const toggleRef = useRef(null);
  useEffect(() => {
    if (plan && focusDoneOnEntry.current) {
      focusDoneOnEntry.current = false;
      toggleRef.current?.focus();
    }
  }, [plan]);

  // Una scheda che non c'è (o non è dell'utente) riporta all'elenco, ma solo a schede caricate
  useEffect(() => {
    if (plansLoaded && !plan) navigate('/schede', { replace: true });
  }, [plansLoaded, plan, navigate]);

  // Annullando, un dialog si chiude subito e la scheda o l'esercizio su cui lavorava restano ancora 200 ms, a
  // dissolvenza finita; «Elimina giorno» e la conferma di «Elimina esercizio» lo dimenticano subito.
  const [openEditPlanDialog, setOpenEditPlanDialog] = useState(false);
  const [planToEdit, setPlanToEdit] = useState(null);
  const [openDeletePlanDialog, setOpenDeletePlanDialog] = useState(false);
  const [planToDelete, setPlanToDelete] = useState(null);
  const [dayToDelete, setDayToDelete] = useState(null);
  const [openDeleteExerciseDialog, setOpenDeleteExerciseDialog] = useState(false);
  const [exerciseToDelete, setExerciseToDelete] = useState(null); // { dayId, exercise }
  const [openEditExerciseDialog, setOpenEditExerciseDialog] = useState(false);
  const [exerciseToEdit, setExerciseToEdit] = useState(null); // { dayId, exercise }
  const [openExerciseDialog, setOpenExerciseDialog] = useState(false);
  const [selectedDayId, setSelectedDayId] = useState(null); // l'id, non il posto: un riordino a finestra aperta cambia i posti
  const closeEditTimer = useRef();

  const handleOpenEditPlanDialog = () => {
    setPlanToEdit(plan);
    setOpenEditPlanDialog(true);
  };

  const handleCloseEditPlanDialog = () => {
    setOpenEditPlanDialog(false);
    setTimeout(() => setPlanToEdit(null), 200);
  };

  const handleOpenDeletePlanDialog = () => {
    setPlanToDelete(plan);
    setOpenDeletePlanDialog(true);
  };

  const handleCloseDeletePlanDialog = () => {
    setOpenDeletePlanDialog(false);
    setTimeout(() => setPlanToDelete(null), 200); // Piccolo ritardo per evitare flickering
  };

  // Eliminata la scheda si torna all'elenco, che mostra l'avviso (questa pagina si smonta)
  const handleDeletePlan = async (toDelete) => {
    const deleted = await deletePlan(toDelete.id);
    if (deleted) navigate('/schede', { replace: true, state: { notice: t('plans.msg.plan_deleted') } });
    return deleted;
  };

  const handleOpenDeleteExerciseDialog = (target) => {
    setExerciseToDelete(target);
    setOpenDeleteExerciseDialog(true);
  };

  const handleCloseDeleteExerciseDialog = () => {
    setOpenDeleteExerciseDialog(false);
    setTimeout(() => setExerciseToDelete(null), 200);
  };

  const handleConfirmDeleteExercise = async (target) => {
    try {
      await deleteExercise(target);
    } finally {
      setOpenDeleteExerciseDialog(false);
      setExerciseToDelete(null);
    }
  };

  const handleOpenEditExerciseDialog = (target) => {
    clearTimeout(closeEditTimer.current);
    setExerciseToEdit(target);
    setOpenEditExerciseDialog(true);
  };

  const handleCloseEditExerciseDialog = () => {
    setOpenEditExerciseDialog(false);
    closeEditTimer.current = setTimeout(() => setExerciseToEdit(null), 200);
  };

  const handleOpenExerciseDialog = (dayId) => {
    setSelectedDayId(dayId);
    setOpenExerciseDialog(true);
  };

  // Il Focus si apre con il giorno scelto già selezionato
  const handleStart = (day) => navigate('/focus', { state: { suggestedDayId: day.id } });

  const isFree = account.tier === 'free';
  const readOnly = !!plan?.read_only;
  const noticeReason = plan && readOnlyNoticeReason(plan);
  const active = !!plan?.is_active;

  return (
    <Box sx={{ pb: 3 }}>
      {plan ? (
        <>
          {/* Con un nome su più righe freccia e pulsante restano all'altezza della prima */}
          <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, mb: 1 }}>
            <BackArrow to="/schede" label={t('nav.plans')} />
            <Typography variant="pageTitle" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{plan.name}</Typography>
            <Button
              ref={toggleRef}
              variant="outlined"
              aria-pressed={editing}
              onClick={() => setEditing((on) => !on)}
              sx={{ ...NEUTRAL_OUTLINED, ...TITLE_ROW_BUTTON, fontWeight: 600, flexShrink: 0, ...(editing && { bgcolor: 'action.selected' }) }}
            >
              {editing ? t('plans.edit_done') : t('plans.edit_mode')}
            </Button>
          </Box>

          <Box sx={{ mb: 2 }}>
            {active && <ActiveBadge />}
            {/* Montato anche con la scheda attiva e in modifica: la conferma non sparisca di colpo, la guardia non si azzeri */}
            <ActivatePlan
              key={plan.id}
              plan={plan}
              visible={!active && !editing}
              readGoalBeforeActivate={readGoalBeforeActivate}
              activatePlan={activatePlan}
            />
          </Box>

          {plan.description && (
            <Typography sx={{ fontSize: '1rem', color: 'text.secondary', lineHeight: 1.5, mb: 2 }}>{plan.description}</Typography>
          )}
          {noticeReason && <ReadOnlyNotice reason={noticeReason} limits={account.limits} isFree={isFree} />}

          <Grid container spacing={2.5}>
            {(plan.days || []).map((day, dayIndex) => (
              <Grid item xs={12} md={6} key={day.id}>
                <PlanDay
                  day={day}
                  editing={editing}
                  readOnly={readOnly}
                  canStart={active && (day.exercises?.length ?? 0) > 0}
                  canDelete={plan.days.length > 1}
                  onStart={handleStart}
                  onRenameDay={openRename}
                  move={{
                    index: dayIndex,
                    count: plan.days.length,
                    onMove: (d, direction) => moveDayOnce(plan, d, direction),
                    movingDirection: moving?.kind === 'day' && moving.id === day.id ? moving.direction : null,
                  }}
                  onAddExercise={() => handleOpenExerciseDialog(day.id)}
                  onDeleteDay={setDayToDelete}
                  onEditExercise={handleOpenEditExerciseDialog}
                  onDeleteExercise={handleOpenDeleteExerciseDialog}
                  exerciseMove={{
                    onMove: moveExerciseOnce,
                    movingId: moving?.kind === 'exercise' ? moving.id : null,
                    movingDirection: moving?.kind === 'exercise' ? moving.direction : null,
                  }}
                />
              </Grid>
            ))}
          </Grid>

          {/* Montato anche fuori dalla modifica, perché «Fatto» → «Modifica» non azzeri la guardia dell'aggiunta: il bottone si
              disegna solo con «Modifica» acceso, la finestra della scelta anche senza (se una lettura già partita la apre).
              `key` = la scheda: la guardia e la scelta sono di una scheda, cambiandola (stessa pagina, cronologia del browser)
              non devono passare alla nuova. */}
          {!readOnly && (
            <AddDay
              key={plan.id}
              plan={plan}
              editing={editing}
              dayLimit={account.limits?.days_per_plan}
              isFree={isFree}
              readGoalBeforeAddDay={readGoalBeforeAddDay}
              addDay={addDay}
            />
          )}

          {editing && (
            <Box sx={{ ...ACTIONS_ROW, mt: 3 }}>
              <Button variant="outlined" onClick={handleOpenEditPlanDialog} sx={{ ...NEUTRAL_OUTLINED, minHeight: 44, fontWeight: 600 }}>
                {t('plans.edit_details')}
              </Button>
              <Button onClick={handleOpenDeletePlanDialog} sx={(theme) => ({ ...DANGER_TEXT, ...flushTextButtonInActionsRowOnPage(theme) })}>
                {t('plans.delete_plan_action')}
              </Button>
            </Box>
          )}

          <EditPlanDialog
            open={openEditPlanDialog}
            plan={planToEdit}
            onClose={handleCloseEditPlanDialog}
            onSave={updatePlan}
          />

          {renameDialog}

          <DeleteDayDialog
            day={dayToDelete}
            onClose={() => setDayToDelete(null)}
            onDelete={deleteDay}
            features={account.features}
            goalDays={active ? plan.days.length : null}
            readGoalBeforeDeleteDay={readGoalBeforeDeleteDay}
          />

          <ExerciseDialog
            open={openExerciseDialog}
            onClose={() => setOpenExerciseDialog(false)}
            onAdd={addExercise}
            dayId={selectedDayId}
            plansLink={isFree}
          />

          <DeletePlanDialog
            open={openDeletePlanDialog}
            plan={planToDelete}
            onClose={handleCloseDeletePlanDialog}
            onDelete={handleDeletePlan}
            readGoalAfterDelete={readGoalAfterDelete}
          />

          <DeleteExerciseDialog
            open={openDeleteExerciseDialog}
            target={exerciseToDelete}
            onClose={handleCloseDeleteExerciseDialog}
            onDelete={handleConfirmDeleteExercise}
          />

          <EditExerciseDialog
            open={openEditExerciseDialog}
            target={exerciseToEdit}
            onClose={handleCloseEditExerciseDialog}
            onSave={updateExercise}
          />
        </>
      ) : plansError ? (
        <>
          {/* Come l'errore della pagina di un esercizio: senza la scheda non c'è il nome, il titolo è quello dell'elenco */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
            <BackArrow to="/schede" label={t('nav.plans')} />
            <Typography variant="pageTitle" sx={{ flex: 1, minWidth: 0 }}>{t('nav.plans')}</Typography>
          </Box>
          <LoadError message={requestErrorText(plansError, t, t('plans.load_error'))} onRetry={reloadPlans} />
        </>
      ) : (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 6 }}><CircularProgress /></Box>
      )}

      <Snackbar open={snackbar.open} autoHideDuration={6000} onClose={closeSnackbar} sx={noticeSx}>
        <Alert onClose={closeSnackbar} severity={snackbar.severity} sx={{ width: '100%' }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default PlanPage;
