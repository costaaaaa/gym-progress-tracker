import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { cancelEmailChange } from '../../api/emailVerification';
import useSettingSave from '../../hooks/useSettingSave';

// L'annullamento del cambio di indirizzo in attesa, fatto dentro la finestra «Email»: `run()` chiede al server di
// toglierlo, aggiorna lo stato dell'email con la risposta (la riga non mostra più il cambio, anche se la rilettura non riesce) e lascia l'esito nella finestra: `status`
// («Cambio di indirizzo annullato.») o `error` (rete assente, messaggio del server o testo generico). Torna true se è
// riuscito. `saving` è vero mentre la richiesta è in corso (la finestra non si chiude e una seconda richiesta è
// ignorata); `clearOutcome()` svuota l'esito alla riapertura.
export default function useEmailChangeCancel() {
  const { t } = useTranslation();
  const { refreshEmailState } = useAuth();
  const { pending, error, status, save, clearOutcome } = useSettingSave({
    errorText: (err) => err.message,
    savedText: t('emailstatus.cancelled'),
  });

  const run = () => save(true, async () => {
    const res = await cancelEmailChange();
    if (!res.ok) throw new Error(res.status === 0 ? t('emailconfirm.error_network') : (res.data?.message || t('emailconfirm.error_generic')));
    await refreshEmailState('', { pendingEmail: null });
  });

  return { saving: pending !== null, error, status, run, clearOutcome };
}
