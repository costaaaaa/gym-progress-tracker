import { useEffect, useId, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Grid, Snackbar, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { useNavigate, useParams } from 'react-router-dom';
import BackArrow from '../../components/BackArrow';
import { useTranslation } from 'react-i18next';
import { usePageMeta } from '../../hooks/usePageMeta';
import { useSnackbarAboveBar } from '../../hooks/useSnackbarAboveBar';
import ExerciseDialog from '../../components/ExerciseDialog';
import ButtonSpinner from '../../components/ButtonSpinner';
import LockedRow from '../../components/LockedRow';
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
import AddDayGoalDialog from './AddDayGoalDialog';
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
    readGoalBeforeAddDay, readGoalBeforeDeleteDay,
    updatePlan, activatePlan, deletePlan, addDay, deleteDay, addExercise, deleteExercise, updateExercise, moveExercise,
  } = usePlans();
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
  const [selectedDayIndex, setSelectedDayIndex] = useState(null);
  const closeEditTimer = useRef();

  // «Aggiungi giorno»: sulla scheda attiva con l'obiettivo automatico che cambierebbe si apre prima la scelta
  // (AddDayGoalDialog), che a finestra chiusa tiene la sua `goalChoice` ancora 200 ms, a dissolvenza finita. Il tocco
  // vale una volta finché la lettura o la richiesta sono in corso (`addDayBusy` risponde subito, `addingDay` si vede).
  const [goalChoice, setGoalChoice] = useState(null);
  const [openGoalDialog, setOpenGoalDialog] = useState(false);
  const [addingDay, setAddingDay] = useState(false);
  const addDayBusy = useRef(false);
  const closeGoalTimer = useRef();
  const dayLimitId = useId();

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

  const handleOpenExerciseDialog = (dayIndex) => {
    setSelectedDayIndex(dayIndex);
    setOpenExerciseDialog(true);
  };

  const handleAddDay = async () => {
    if (addDayBusy.current) return;
    addDayBusy.current = true;
    setAddingDay(true);
    try {
      if (plan.is_active) {
        const choice = await readGoalBeforeAddDay(plan.days.length);
        if (choice === undefined) return; // lettura non riuscita: già avvisato, non si aggiunge niente
        if (choice) {
          clearTimeout(closeGoalTimer.current);
          setGoalChoice(choice);
          setOpenGoalDialog(true);
          return;
        }
      }
      await addDay(plan);
    } finally {
      addDayBusy.current = false;
      setAddingDay(false);
    }
  };

  const handleCloseGoalDialog = () => {
    setOpenGoalDialog(false);
    closeGoalTimer.current = setTimeout(() => setGoalChoice(null), 200);
  };

  // Il Focus si apre con il giorno scelto già selezionato
  const handleStart = (day) => navigate('/focus', { state: { suggestedDayId: day.id } });

  const isFree = account.tier === 'free';
  const readOnly = !!plan?.read_only;
  const noticeReason = plan && readOnlyNoticeReason(plan);
  const active = !!plan?.is_active;
  const dayLimit = account.limits?.days_per_plan;
  const atDayLimit = dayLimit != null && (plan?.days?.length ?? 0) >= dayLimit;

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
            {!active && !editing && (
              <Button variant="outlined" onClick={() => activatePlan(plan.id)} sx={{ ...NEUTRAL_OUTLINED, minHeight: 44, fontWeight: 600 }}>
                {t('plans.make_active')}
              </Button>
            )}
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
                  onAddExercise={() => handleOpenExerciseDialog(dayIndex)}
                  onDeleteDay={setDayToDelete}
                  onEditExercise={handleOpenEditExerciseDialog}
                  onDeleteExercise={handleOpenDeleteExerciseDialog}
                  onMoveExercise={moveExercise}
                />
              </Grid>
            ))}
          </Grid>

          {editing && !readOnly && (
            <Box sx={{ mt: 2.5 }}>
              <Button
                variant="outlined"
                color="inherit"
                startIcon={addingDay ? <ButtonSpinner /> : <AddIcon />}
                onClick={handleAddDay}
                disabled={atDayLimit}
                aria-describedby={atDayLimit ? dayLimitId : undefined}
                aria-busy={addingDay || undefined}
                sx={{ ...NEUTRAL_OUTLINED, minHeight: 44, fontWeight: 600 }}
              >
                {t('plans.add_day')}
              </Button>
              {atDayLimit && (isFree ? (
                <LockedRow sx={{ mt: 1.5, mb: 0 }}>
                  <span id={dayLimitId}>{t('plans.day_limit', { max: dayLimit })} {t('plans.day_limit_free')}</span>
                </LockedRow>
              ) : (
                <Typography id={dayLimitId} sx={{ mt: 1.5, fontSize: '1rem', color: 'text.secondary', lineHeight: 1.5 }}>
                  {t('plans.day_limit', { max: dayLimit })}
                </Typography>
              ))}
            </Box>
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

          <DeleteDayDialog
            day={dayToDelete}
            onClose={() => setDayToDelete(null)}
            onDelete={deleteDay}
            features={account.features}
            goalDays={active ? plan.days.length : null}
            readGoalBeforeDeleteDay={readGoalBeforeDeleteDay}
          />

          <AddDayGoalDialog
            open={openGoalDialog}
            choice={goalChoice}
            onClose={handleCloseGoalDialog}
            onAdd={(keepGoal) => addDay(plan, { keepGoal, showGoal: true })}
          />

          <ExerciseDialog
            open={openExerciseDialog}
            onClose={() => setOpenExerciseDialog(false)}
            onAdd={(dayIndex, exercise) => addExercise(plan.days[dayIndex].id, exercise)}
            dayIndex={selectedDayIndex}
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
