import { useId, useState } from 'react';
import { Box, Typography, Button, Grid, Alert, Snackbar, Card, CardActionArea, CircularProgress } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePageMeta } from '../hooks/usePageMeta';
import { useSnackbarAboveBar } from '../hooks/useSnackbarAboveBar';
import { TITLE_FONT_FAMILY } from '../utils/fonts';
import { TITLE_ROW_BUTTON } from '../utils/buttonStyles';
import LockedRow from '../components/LockedRow';
import LoadError from '../components/LoadError';
import { requestErrorText } from '../utils/requestError';
import usePlans from './plans/usePlans';
import useArrivalState from './plans/useArrivalState';
import PlanListCard from './plans/PlanListCard';
import ReadOnlyNotice, { readOnlyNoticeReason } from './plans/ReadOnlyNotice';
import NewPlanDialog from './plans/NewPlanDialog';

// Pagina «Schede» (/schede): l'elenco compatto, una card per scheda che porta alla sua pagina (/schede/:id).
const Plans = () => {
  const { t } = useTranslation();
  const noticeSx = useSnackbarAboveBar();
  const navigate = useNavigate();
  usePageMeta(t('nav.plans'), t('plans.meta.description'));
  const { workoutPlans, plansLoaded, plansError, reloadPlans, account, snackbar, closeSnackbar, notify, createPlan } = usePlans();
  useArrivalState(notify);
  const [openDialog, setOpenDialog] = useState(false);
  const allExercisesId = useId();
  const planLimitId = useId();

  // Creata la scheda si va alla sua pagina con «Modifica» già acceso, per aggiungere subito gli esercizi; l'avviso
  // di riuscita va con lei, perché questa schermata si smonta. Se la scheda non si crea l'errore va alla finestra
  // (`onError`), che lo scrive al suo interno: la notifica di questa pagina non si apre
  const handleCreate = async (values, numDays, onError) => {
    const created = await createPlan(values, numDays, onError);
    if (created === null) return false;
    navigate(`/schede/${created.id}`, { state: { edit: true, notice: created.notice ?? t('plans.msg.created') } });
    return true;
  };

  const isFree = account.tier === 'free';
  const readOnlyAbovePlans = workoutPlans.some((plan) => readOnlyNoticeReason(plan) === 'plans_over_limit');
  const atPlanLimit = isFree && !!account.limits && workoutPlans.length >= account.limits.plans;

  return (
    <Box sx={{ pb: 3 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2, mb: 3 }}>
        <Typography variant="pageTitle">{t('nav.plans')}</Typography>
        {/* Al limite di schede il bottone non è `disabled` (uscirebbe dal giro della tastiera e la riga che spiega il limite
            non si raggiungerebbe da lui): ha `aria-disabled`, il tocco non fa niente e `aria-describedby` rimanda al testo
            della riga. L'aspetto è quello del contained spento di MUI, che con `aria-disabled` non scatta da solo; la
            regola per hover, clic e fuoco ripete sfondo e ombra perché vincano per specificità e non per l'ordine in
            cui le regole vengono scritte. Durante il caricamento resta `disabled`: è uno stato di passaggio, senza riga
            da leggere. */}
        <Button
          variant="contained"
          startIcon={<AddIcon sx={{ color: 'white' }} fontSize="small" />}
          onClick={atPlanLimit ? undefined : () => setOpenDialog(true)}
          disabled={!account.loaded || !plansLoaded}
          disableRipple={atPlanLimit}
          aria-disabled={atPlanLimit || undefined}
          aria-describedby={atPlanLimit ? planLimitId : undefined}
          sx={{
            ...TITLE_ROW_BUTTON, fontSize: '1rem', fontWeight: 600,
            '&[aria-disabled="true"]': {
              color: 'action.disabled', bgcolor: 'action.disabledBackground', boxShadow: 'none', cursor: 'default',
              '&:hover, &:active, &.Mui-focusVisible': { bgcolor: 'action.disabledBackground', boxShadow: 'none' },
            },
          }}
        >
          {t('plans.new')}
        </Button>
      </Box>
      {atPlanLimit && (
        <LockedRow><span id={planLimitId}>{t('plans.locked_plans', { used: workoutPlans.length, max: account.limits.plans })}</span></LockedRow>
      )}
      {readOnlyAbovePlans && <ReadOnlyNotice reason="plans_over_limit" limits={account.limits} isFree={isFree} />}

      {/* Uno solo alla volta: l'errore di lettura (diverso da «nessuna scheda», un elenco letto e vuoto), la rotella, l'elenco */}
      {plansError ? (
        <LoadError message={requestErrorText(plansError, t, t('plans.load_error'))} onRetry={reloadPlans} />
      ) : !plansLoaded ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
      ) : (
        <Grid container spacing={2.5}>
          {workoutPlans.map((plan) => (
            <Grid item xs={12} md={6} key={plan.id}>
              <PlanListCard plan={plan} />
            </Grid>
          ))}
        </Grid>
      )}

      {/* In fondo anche senza schede: l'elenco di tutti gli esercizi si apre sempre da qui */}
      <Card sx={{ mt: 2.5 }}>
        <CardActionArea
          component={RouterLink}
          to="/schede/esercizi"
          aria-labelledby={`${allExercisesId}-title`}
          aria-describedby={`${allExercisesId}-hint`}
          sx={{ minHeight: 64, p: 2.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}
        >
          <Box>
            <Typography id={`${allExercisesId}-title`} sx={{ fontFamily: TITLE_FONT_FAMILY, fontWeight: 700, fontSize: '1rem' }}>
              {t('plans.exercises.title')}
            </Typography>
            <Typography id={`${allExercisesId}-hint`} sx={{ mt: 0.5, fontSize: '1rem', color: 'text.secondary' }}>
              {t('plans.exercises.hint')}
            </Typography>
          </Box>
          <ChevronRightIcon sx={{ color: 'text.secondary', flexShrink: 0 }} />
        </CardActionArea>
      </Card>

      <NewPlanDialog
        open={openDialog}
        onClose={() => setOpenDialog(false)}
        onCreate={handleCreate}
        dayLimit={account.limits?.days_per_plan}
        isFree={isFree}
      />

      <Snackbar open={snackbar.open} autoHideDuration={6000} onClose={closeSnackbar} sx={noticeSx}>
        <Alert onClose={closeSnackbar} severity={snackbar.severity} sx={{ width: '100%' }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default Plans;
