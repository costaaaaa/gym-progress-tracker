import { useId, useRef, useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { useTranslation } from 'react-i18next';
import ButtonSpinner from '../../components/ButtonSpinner';
import LockedRow from '../../components/LockedRow';
import { NEUTRAL_OUTLINED } from '../../utils/buttonStyles';
import AddDayGoalDialog from './AddDayGoalDialog';

// «Aggiungi giorno» in fondo ai giorni di una scheda modificabile: il bottone (solo con «Modifica» acceso, `editing`), la
// riga del tetto del livello e, sulla scheda attiva con l'obiettivo automatico che cambierebbe, la scelta prima di aggiungere
// (AddDayGoalDialog). `dayLimit` è il tetto dei giorni dell'account (null se non si conosce: decide il server), `isFree`
// aggiunge alla riga del tetto il rimando al piano superiore. `readGoalBeforeAddDay(giorni)` e `addDay(scheda, opzioni)`
// sono quelli di usePlans.
// Il componente resta montato anche con «Modifica» spento (PlanPage lo monta su ogni scheda non in sola lettura) e fuori
// dalla modifica non disegna il bottone né la riga del tetto: così spegnere e riaccendere «Modifica» non azzera la guardia,
// la rotellina né la scelta, e una lettura dell'obiettivo ancora in corso apre la scelta (la finestra, non il bottone)
// anche se nel frattempo «Modifica» è stato spento. PlanPage lo monta con `key` = id della scheda: cambiando scheda a
// pagina montata l'istanza è un'altra, e la lettura partita sulla scheda di prima non apre la scelta su quella nuova.
// Al tetto il bottone non è `disabled` (uscirebbe dal giro della tastiera, e se l'aggiunta porta la scheda al tetto
// perderebbe il fuoco): ha `aria-disabled`, l'aspetto spento, il tocco non fa niente e `aria-describedby` rimanda alla
// riga del tetto, come la X delle finestre con la chiusura bloccata. Durante la richiesta resta acceso (tiene il fuoco).
// La scelta resta in `goalChoice` ancora 200 ms a finestra chiusa, a dissolvenza finita. Il tocco vale una volta finché
// la lettura o la richiesta sono in corso (`busy` risponde subito, `adding` si vede: la rotellina al posto del «+»).
const AddDay = ({ plan, editing, dayLimit, isFree, readGoalBeforeAddDay, addDay }) => {
  const { t } = useTranslation();
  const [goalChoice, setGoalChoice] = useState(null);
  const [openGoalDialog, setOpenGoalDialog] = useState(false);
  const [adding, setAdding] = useState(false);
  const busy = useRef(false);
  const closeTimer = useRef();
  const dayLimitId = useId();
  const atDayLimit = dayLimit != null && (plan.days?.length ?? 0) >= dayLimit;

  const handleAddDay = async () => {
    if (busy.current) return;
    busy.current = true;
    setAdding(true);
    try {
      if (plan.is_active) {
        const choice = await readGoalBeforeAddDay(plan.days.length);
        if (choice === undefined) return; // lettura non riuscita: già avvisato, non si aggiunge niente
        if (choice) {
          clearTimeout(closeTimer.current);
          setGoalChoice(choice);
          setOpenGoalDialog(true);
          return;
        }
      }
      await addDay(plan);
    } finally {
      busy.current = false;
      setAdding(false);
    }
  };

  const handleCloseGoalDialog = () => {
    setOpenGoalDialog(false);
    closeTimer.current = setTimeout(() => setGoalChoice(null), 200);
  };

  return (
    <>
      {editing && (
        <Box sx={{ mt: 2.5 }}>
          <Button
            variant="outlined"
            color="inherit"
            startIcon={adding ? <ButtonSpinner /> : <AddIcon />}
            onClick={atDayLimit ? undefined : handleAddDay}
            aria-disabled={atDayLimit || undefined}
            aria-describedby={atDayLimit ? dayLimitId : undefined}
            aria-busy={adding || undefined}
            sx={{ ...NEUTRAL_OUTLINED, minHeight: 44, fontWeight: 600, '&[aria-disabled="true"]': { opacity: 0.5 } }}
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

      <AddDayGoalDialog
        open={openGoalDialog}
        choice={goalChoice}
        onClose={handleCloseGoalDialog}
        onAdd={(keepGoal, onError) => addDay(plan, { keepGoal, showGoal: true, onError })}
      />
    </>
  );
};

export default AddDay;
