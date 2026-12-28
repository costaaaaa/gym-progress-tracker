import { useRef, useState } from 'react';
import { Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import ButtonSpinner from '../../components/ButtonSpinner';
import { NEUTRAL_OUTLINED } from '../../utils/buttonStyles';
import ActivatePlanGoalDialog from './ActivatePlanGoalDialog';

// «Rendi attiva» di una scheda non attiva: prima legge l'obiettivo settimanale (`readGoalBeforeActivate(giorni)`, di usePlans).
// Se attivandola cambia, apre la conferma (ActivatePlanGoalDialog) e la scheda si attiva solo con «Attiva»; se non cambia, o
// se la lettura non riesce, si attiva subito, senza finestra (`activatePlan(id)`). Il bottone si disegna solo con `visible`; il
// componente resta montato anche senza, perché una lettura già partita apra la conferma anche se nel frattempo «Modifica» è
// stato acceso, e perché la conferma non sparisca di colpo quando la scheda diventa attiva. PlanPage lo monta con `key` = id
// della scheda. Il tocco vale una volta finché la lettura o la richiesta sono in corso (`busy` risponde subito, `working`
// si vede: la rotellina). Il cambio resta in `change` ancora 200 ms a finestra chiusa, a dissolvenza finita.
const ActivatePlan = ({ plan, visible, readGoalBeforeActivate, activatePlan }) => {
  const { t } = useTranslation();
  const [change, setChange] = useState(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [working, setWorking] = useState(false);
  const busy = useRef(false);
  const closeTimer = useRef();

  const handleActivate = async () => {
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    try {
      const found = await readGoalBeforeActivate((plan.days || []).length);
      if (found) {
        clearTimeout(closeTimer.current);
        setChange(found);
        setOpenDialog(true);
        return;
      }
      await activatePlan(plan.id);
    } finally {
      busy.current = false;
      setWorking(false);
    }
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    closeTimer.current = setTimeout(() => setChange(null), 200);
  };

  return (
    <>
      {visible && (
        <Button
          variant="outlined"
          onClick={handleActivate}
          startIcon={working ? <ButtonSpinner /> : undefined}
          aria-busy={working || undefined}
          sx={{ ...NEUTRAL_OUTLINED, minHeight: 44, fontWeight: 600 }}
        >
          {t('plans.make_active')}
        </Button>
      )}

      <ActivatePlanGoalDialog
        open={openDialog}
        change={change}
        onClose={handleCloseDialog}
        onActivate={(onError) => activatePlan(plan.id, { showGoal: true, onError })}
      />
    </>
  );
};

export default ActivatePlan;
