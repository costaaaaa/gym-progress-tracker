import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { format, parseISO } from 'date-fns';
import { API_BASE_URL } from '../../config';
import { samePlannedSets } from '../../utils/plannedSets';
import { requestErrorText } from '../../utils/requestError';
import { WEEKLY_GOAL_MAX, WEEKLY_GOAL_DEFAULT, goalFromPlanDays, weeklyGoalChange, weeklyGoalAfter } from '../../utils/weeklyGoal';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

// Le schede attive vanno per prime, l'ordine del server resta per le altre
const activeFirst = (records) => [...records].sort((a, b) => {
  if (a.is_active && !b.is_active) return -1;
  if (!a.is_active && b.is_active) return 1;
  return 0;
});

// Tentativi della rilettura dopo il salvataggio di un esercizio, oltre al primo: dopo 2 s, poi dopo altri 5 s
const RETRY_DELAYS = [2000, 5000];

// L'esercizio `exerciseId` del giorno `dayId` nelle schede, o undefined
const findExercise = (plans, dayId, exerciseId) => {
  for (const plan of plans) {
    const day = (plan.days || []).find((d) => d.id === dayId);
    const found = (day?.exercises || []).find((ex) => ex.id === exerciseId);
    if (found) return found;
  }
  return undefined;
};

// L'utente di user/read.php, o lancia se la lettura non riesce (rete, risposta che non è ok o che non è JSON)
const readUser = async () => {
  const response = await fetch(`${API_BASE_URL}api/user/read.php`, { credentials: 'include' });
  if (!response.ok) throw new Error('');
  return response.json();
};

// Il cambio dell'obiettivo automatico che farebbe un'azione sulla scheda attiva (regola in utils/weeklyGoal.js): { from, to, rises }
// o null se non cambia, se l'obiettivo è scelto o se la lettura fallisce (la riga sull'obiettivo è solo un'informazione in più)
const readGoalChange = async (planDaysAfter) => {
  try {
    return weeklyGoalChange(await readUser(), planDaysAfter);
  } catch { /* solo un'informazione in più */ }
  return null;
};

// Le opzioni del testo dell'avviso con l'obiettivo (plurale su `count`): con `from`, il lunedì da cui vale, il testo con «da lunedì»
const goalNoticeOptions = (after) => ({
  count: after.goal,
  context: after.from ? 'from' : undefined,
  date: after.from ? format(parseISO(after.from), 'dd/MM') : undefined,
});

// Il testo `key` dell'avviso con l'obiettivo dopo un'azione, riletto dal server ({ goal, from }: vedi weeklyGoalAfter), o null se
// non c'è: obiettivo scelto dall'utente, lettura caduta (l'avviso con l'obiettivo è solo un'informazione in più: senza, resta
// quello di prima) o `accept(after)` falso (`accept` è facoltativo: un filtro su `after`)
const readGoalNotice = async (t, key, accept = () => true) => {
  let after = null;
  try {
    after = weeklyGoalAfter(await readUser());
  } catch { /* solo un'informazione in più */ }
  return after && accept(after) ? t(key, goalNoticeOptions(after)) : null;
};

// Le schede con `values` fusi sull'esercizio `exerciseId` del giorno `dayId`; le altre parti restano le stesse
const withExerciseValues = (plans, dayId, exerciseId, values) => plans.map((plan) => (!plan.days ? plan : {
  ...plan,
  days: plan.days.map((day) => (day.id !== dayId || !day.exercises ? day : {
    ...day,
    exercises: day.exercises.map((ex) => (ex.id === exerciseId ? { ...ex, ...values } : ex)),
  })),
}));

// Le schede con il nome del giorno `dayId` cambiato in `name`; le altre parti restano le stesse
const withDayName = (plans, dayId, name) => plans.map((plan) => (!plan.days ? plan : {
  ...plan,
  days: plan.days.map((day) => (String(day.id) === String(dayId) ? { ...day, name } : day)),
}));

// Le schede con i giorni della scheda `planId` nell'ordine di `ordered` (i giorni della risposta di reorder_day.php, con il
// day_order nuovo): ogni giorno a schermo tiene i suoi esercizi; uno che la risposta non nomina resta in fondo, uno che la
// risposta nomina e a schermo non c'è non si aggiunge (arriva con la rilettura). Le altre parti restano le stesse
const withDaysInOrder = (plans, planId, ordered) => plans.map((plan) => {
  if (String(plan.id) !== String(planId) || !plan.days) return plan;
  const place = new Map(ordered.map((d, i) => [String(d.id), i]));
  const rank = (day) => place.get(String(day.id)) ?? ordered.length;
  return {
    ...plan,
    days: plan.days
      .map((day) => (place.has(String(day.id)) ? { ...day, day_order: Number(ordered[place.get(String(day.id))].day_order) } : day))
      .sort((a, b) => rank(a) - rank(b)),
  };
});

// Schede, piano e limiti dell'utente, e i comandi che li cambiano. Ogni comando manda la richiesta, mostra
// l'avviso e rilegge le schede. updatePlan, activatePlan, deletePlan, deleteDay, addDay, renameDay, moveDay, moveExercise, addExercise e deleteExercise
// restituiscono true se il server ha accettato, false se no; createPlan { id, notice } della scheda creata (notice è l'avviso con
// l'obiettivo settimanale, o null) o null;
// updateExercise non restituisce nulla. `plansLoaded` diventa vero alla prima lettura riuscita e non superata.
// Se la prima lettura (non superata) fallisce `plansError` tiene l'errore (la pagina ne sceglie il testo, nella lingua di quel momento) e
// `reloadPlans` la rifà; una rilettura che fallisce dopo dati già letti lascia i dati e, per rete assente, tempo scaduto o
// risposta illeggibile, avvisa con la notifica (non se nel frattempo è partita un'altra rilettura: decide quella); un errore
// leggibile del server senza `records` resta in silenzio, come prima.
// updateExercise è diverso: quando il server ha salvato, i valori salvati sono già a schermo e la rilettura parte in
// sottofondo, ritentata in silenzio se cade (vedi sotto).
// `notify` mostra un avviso (anche quello portato da un'altra schermata). Non sa nulla di come la pagina mostra i dati.
// createPlan, updatePlan, renameDay e addDay (le richieste che partono da una finestra che resta aperta se il server rifiuta)
// prendono un `onError(testo)` facoltativo: se c'è, l'errore va a lui, che lo scrive dentro la finestra, e la notifica della
// pagina non si apre (con la finestra aperta il resto della pagina è nascosto ai lettori di schermo e la notifica non
// verrebbe letta). Senza `onError` l'errore esce nella notifica, come per ogni altro comando. La riuscita esce sempre nella notifica.
export default function usePlans() {
  const { t } = useTranslation();
  const [workoutPlans, setWorkoutPlans] = useState([]);
  const [plansLoaded, setPlansLoaded] = useState(false);
  const [plansError, setPlansError] = useState(null);
  const plansLoadedRef = useRef(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  // Piano, limiti e funzioni dell'utente (user/read.php). Se la lettura fallisce restano senza valori: nessun
  // tetto lato client, decide il server (limite accettato).
  const [account, setAccount] = useState({ loaded: false, tier: null, limits: null, features: [] });

  const notify = useCallback((message, severity) => setSnackbar({ open: true, message, severity }), []);
  const closeSnackbar = () => setSnackbar((prev) => ({ ...prev, open: false }));
  // L'errore di un comando: a `onError` (la finestra da cui è partito) se c'è, se no alla notifica della pagina
  const fail = (text, onError) => (onError ? onError(text) : notify(text, 'error'));

  // Rilettura rimandata di updateExercise: allo smontaggio dell'hook va annullata (e `mounted` ferma quelle in corso).
  const retryTimer = useRef(null);
  const mounted = useRef(true);
  // Conta le riletture delle schede: la prima lettura, «Riprova», le riletture che seguono ogni azione (fetchWorkoutPlans) e quelle
  // in sottofondo dopo il salvataggio di un esercizio, l'aggiunta, la rinomina o lo spostamento di un giorno. Ogni rilettura prende
  // un numero quando parte e scrive o avvisa solo se è ancora l'ultima (e l'hook è montato): una partita prima di un'azione più
  // recente, o di un'altra rilettura, non deve coprirla. Chi alza il contatore rilegge sempre a sua volta.
  const rereadSeqRef = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(retryTimer.current);
    };
  }, []);

  useEffect(() => {
    fetchWorkoutPlans();
    fetchAccount();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchAccount = async () => {
    try {
      const user = await readUser();
      setAccount({
        loaded: true,
        tier: user?.tier ?? null,
        limits: user?.limits ?? null,
        features: Array.isArray(user?.features) ? user.features : [],
      });
    } catch {
      setAccount((prev) => ({ ...prev, loaded: true }));
    }
  };

  // Legge le schede e le mette a schermo: è la prima lettura, quella di «Riprova» e quella che segue le azioni che non hanno già il
  // risultato a schermo. Prende un numero dal contatore: se nel frattempo è partita un'altra rilettura (di un'azione più recente
  // o no) o l'hook è stato smontato, la sua risposta si scarta in silenzio: né le schede, né `plansLoaded`, né `plansError`, né
  // l'avviso rosso (decide la rilettura più recente); se cade resta solo la riga in console. L'avviso verde dell'azione resta.
  // Limite accettato: se cade la rilettura più recente (quelle in sottofondo non avvisano; rereadAfterUpdate ritenta, rereadQuietly
  // no), il risultato dell'azione superata arriva a schermo alla rilettura successiva o ricaricando la pagina; sul server è già giusto.
  const fetchWorkoutPlans = async () => {
    rereadSeqRef.current += 1;
    const seq = rereadSeqRef.current;
    const outdated = () => !mounted.current || seq !== rereadSeqRef.current;
    try {
      const response = await fetch(`${API_BASE_URL}api/workout/read_plans.php`, {
        method: 'GET',
        credentials: 'include'
      });
      const data = await response.json();
      if (outdated()) return;

      if (data.records) {
        setWorkoutPlans(activeFirst(data.records));
        plansLoadedRef.current = true;
        setPlansLoaded(true);
        // Una lettura riuscita chiude l'errore di una precedente, anche se non parte da «Riprova» (azioni che rileggono)
        setPlansError(null);
      } else if (!plansLoadedRef.current) {
        // Un errore del server senza `records` è una lettura fallita come le altre: il suo messaggio, se c'è
        throw new Error(data.message);
      }
    } catch (error) {
      console.error('Error fetching workout plans:', error);
      if (outdated()) return;
      if (plansLoadedRef.current) notify(t('plans.msg.load_error', { message: requestErrorText(error, t) }), 'error');
      else setPlansError(error);
    }
  };

  // «Riprova» dell'errore di lettura: l'errore sparisce (la pagina torna all'indicatore) e le schede si rileggono
  const reloadPlans = () => {
    setPlansError(null);
    fetchWorkoutPlans();
  };

  // Eliminando la scheda attiva non resta nessuna scheda attiva: l'obiettivo automatico torna a quello senza scheda
  const readGoalAfterDelete = useCallback(() => readGoalChange(null), []);

  // Attivando una scheda con `days` giorni: l'obiettivo automatico segue lei
  const readGoalBeforeActivate = useCallback((days) => readGoalChange(days), []);

  // Prima di aggiungere un giorno alla scheda attiva con `days` giorni: { from, to, rises } se `weeklyGoalChange` dà una salita
  // (il sito chiede cosa fare), null se no (una discesa vale subito, il giorno si aggiunge senza finestra). Con WEEKLY_GOAL_MAX
  // giorni o più non cambia e non si legge niente. Se la lettura fallisce avvisa e ritorna undefined: la scelta non si può
  // fare e non si aggiunge niente. Ritorna undefined, in silenzio, anche se la pagina è stata lasciata mentre la lettura era in
  // corso: chi l'ha chiesta non è più lì e non deve partire nessuna aggiunta.
  const readGoalBeforeAddDay = async (days) => {
    if (days >= WEEKLY_GOAL_MAX) return null;
    try {
      const user = await readUser();
      if (!mounted.current) return undefined;
      const change = weeklyGoalChange(user, days + 1);
      return change?.rises ? change : null;
    } catch (error) {
      if (!mounted.current) return undefined;
      console.error('Error reading the weekly goal:', error);
      notify(requestErrorText(error, t, t('common.error_server')), 'error');
      return undefined;
    }
  };

  // Prima di eliminare un giorno dalla scheda attiva con `days` giorni: { from, to, rises } se l'obiettivo automatico cambierebbe,
  // null se no o se la lettura fallisce (come in readGoalAfterDelete)
  const readGoalBeforeDeleteDay = useCallback((days) => (days > WEEKLY_GOAL_MAX ? Promise.resolve(null) : readGoalChange(days - 1)), []);

  // La scheda e i suoi giorni partono in una sola richiesta: il server crea tutto o niente, così un errore non lascia una scheda
  // senza giorni e riprovare non ne crea una seconda. Nessun tempo massimo: la richiesta non è ripetibile (utils/requestTimeout.js).
  // Dà { id, notice } o null. `notice` è l'avviso «Scheda creata. Obiettivo settimanale…», solo se è nata attiva e i suoi
  // giorni danno un obiettivo diverso da quello senza scheda; altrimenti null (chi chiama usa l'avviso di sempre). Il client non chiede
  // `is_active`: una scheda nasce attiva solo se l'utente non ne aveva una attiva, quindi quello senza scheda (WEEKLY_GOAL_DEFAULT)
  // è l'obiettivo che, senza la scheda nuova, varrebbe da lunedì al più tardi: basta il numero dei giorni per sapere se può
  // cambiare, e l'utente si rilegge solo in quel caso. L'avviso con l'obiettivo esce solo se quello riletto è quello della
  // scheda o ha una data; senza data e diverso, la scheda non lo cambia e resta l'avviso di sempre.
  // Limite noto: il client non legge l'utente prima di creare, quindi non distingue un caso. Da mercoledì a domenica, eliminata una
  // scheda attiva da 1 o 2 giorni mentre è in vigore l'obiettivo automatico dei suoi giorni, senza un obiettivo scelto in vigore
  // (l'automatico resta, con il 3 in attesa), scelto in Account un obiettivo che parte lunedì e creata una scheda con gli stessi
  // giorni di quella eliminata, l'utente ha prima e dopo lo stesso obiettivo questa settimana e quello scelto da lunedì, ma
  // l'avviso dice l'obiettivo («Obiettivo settimanale: 2 allenamenti» con 2 giorni; vero per questa settimana).
  const createPlan = async ({ name, description }, numDays, onError) => {
    try {
      const days = Array.from({ length: numDays }, (_, i) => ({ name: t('plans.day_default', { n: i + 1 }) }));
      const response = await fetch(`${API_BASE_URL}api/workout/create_plan.php`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ name, description, days })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || t('plans.msg.create_error'));
      }

      fetchWorkoutPlans();
      let notice = null;
      const planGoal = goalFromPlanDays(numDays);
      if (data.plan.is_active && planGoal !== WEEKLY_GOAL_DEFAULT) {
        notice = await readGoalNotice(t, 'plans.msg.created_goal', (after) => after.from !== null || after.goal === planGoal);
      }
      return { id: data.plan.id, notice };
    } catch (error) {
      console.error('Error creating workout plan:', error);
      fail(requestErrorText(error, t, t('plans.msg.create_error')), onError);
      return null;
    }
  };

  const updatePlan = async (plan, { name, description }, onError) => {
    try {
      const response = await fetch(`${API_BASE_URL}api/workout/update_plan.php`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({
          plan_id: plan.id,
          name,
          description,
          is_active: plan.is_active
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || t('plans.msg.update_error'));
      }

      notify(t('plans.msg.updated'), 'success');
      fetchWorkoutPlans();
      return true;
    } catch (error) {
      console.error('Error updating workout plan:', error);
      fail(requestErrorText(error, t, t('plans.msg.update_error')), onError);
      return false;
    }
  };

  // Attiva la scheda `planId`. Con `showGoal` l'avviso dice anche l'obiettivo automatico dopo l'attivazione (riletto dal server,
  // vedi readGoalNotice); `onError` riceve l'errore al posto della notifica (la finestra della conferma, che resta aperta)
  const activatePlan = async (planId, { showGoal = false, onError } = {}) => {
    try {
      const response = await fetch(`${API_BASE_URL}api/workout/activate_plan.php`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ plan_id: planId })
      });

      const data = await response.json();
      if (response.ok) {
        fetchWorkoutPlans();
        const goalNotice = showGoal ? await readGoalNotice(t, 'plans.msg.activated_goal') : null;
        notify(goalNotice ?? t('plans.msg.activated'), 'success');
        return true;
      }
      throw new Error(data.message);
    } catch (error) {
      fail(requestErrorText(error, t, t('plans.msg.activate_error')), onError);
      return false;
    }
  };

  const deletePlan = async (planId) => {
    try {
      const response = await fetch(`${API_BASE_URL}api/workout/delete_plan.php`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ plan_id: planId })
      });

      const data = await response.json();
      if (response.ok) {
        fetchWorkoutPlans();
        return true;
      }
      throw new Error(data.message);
    } catch (error) {
      notify(requestErrorText(error, t, t('plans.msg.delete_plan_error')), 'error');
      return false;
    }
  };

  // Aggiunge un giorno in fondo alla scheda `plan`, con il nome predefinito che non c'è già («Giorno N», con N = giorni + 1,
  // che sale finché il nome è libero). `keepGoal` chiede al server di lasciare com'è l'obiettivo settimanale automatico;
  // `showGoal` aggiunge all'avviso l'obiettivo in vigore dopo l'aggiunta; `onError` riceve l'errore al posto della notifica
  // (la finestra della scelta, che resta aperta). A risposta riuscita il giorno è già a schermo,
  // con la risposta del server, e le schede si rileggono in sottofondo senza avvisare se la lettura cade. La richiesta non
  // ha tempo massimo (non è ripetibile: utils/requestTimeout.js) e chi chiama non la lancia due volte insieme.
  const addDay = async (plan, { keepGoal = false, showGoal = false, onError } = {}) => {
    const days = plan.days || [];
    const taken = new Set(days.map((d) => d.name));
    let n = days.length + 1;
    while (taken.has(t('plans.day_default', { n }))) n += 1;
    try {
      const response = await fetch(`${API_BASE_URL}api/workout/create_days.php`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({
          plan_id: plan.id,
          days: [{ name: t('plans.day_default', { n }) }],
          ...(keepGoal && { keep_weekly_goal: true }),
        })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || t('plans.msg.add_day_error'));
      }
      const created = data.days?.[0];
      if (created) {
        const newDay = { id: Number(created.id), name: created.name, day_order: Number(created.day_order), exercises: [] };
        setWorkoutPlans((plans) => plans.map((p) => (p.id === plan.id ? { ...p, days: [...(p.days || []), newDay] } : p)));
      }
      // «Resta a N»: l'obiettivo in vigore è quello della risposta. «Porta a»: da mercoledì a domenica il nuovo vale dal
      // lunedì e la risposta non lo dice: si rilegge l'utente
      let message = t('plans.msg.day_added');
      if (showGoal && keepGoal && Number.isInteger(data.weekly_goal)) {
        message = t('plans.msg.day_added_goal', { count: data.weekly_goal });
      } else if (showGoal && !keepGoal) {
        message = (await readGoalNotice(t, 'plans.msg.day_added_goal')) ?? message;
      }
      notify(message, 'success');
      rereadQuietly('Rilettura delle schede dopo l\'aggiunta del giorno non riuscita:');
      return true;
    } catch (error) {
      console.error('Error adding the day:', error);
      fail(requestErrorText(error, t, t('plans.msg.add_day_error')), onError);
      return false;
    }
  };

  // Rinomina il giorno `day` (nome già ripulito dagli spazi da chi chiama). A risposta riuscita il nome della risposta è già a
  // schermo e le schede si rileggono in sottofondo, come in addDay (nessun avviso rosso se la lettura cade). Come la modifica
  // della scheda (update_plan.php), la richiesta non ha tempo massimo (utils/requestTimeout.js). Un rifiuto del server (400 o
  // 409) mostra il suo testo; la rete assente quello della rete.
  const renameDay = async (day, name, onError) => {
    try {
      const response = await fetch(`${API_BASE_URL}api/workout/update_day.php`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ day_id: day.id, name })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || t('plans.msg.rename_day_error'));
      }
      const savedName = typeof data.day?.name === 'string' ? data.day.name : name;
      setWorkoutPlans((plans) => withDayName(plans, day.id, savedName));
      notify(t('plans.msg.day_renamed'), 'success');
      rereadQuietly('Rilettura delle schede dopo la rinomina del giorno non riuscita:');
      return true;
    } catch (error) {
      console.error('Error renaming the day:', error);
      fail(requestErrorText(error, t, t('plans.msg.rename_day_error')), onError);
      return false;
    }
  };

  // Sposta il giorno `day` di un posto nella scheda `plan`, `direction` è 'up' o 'down' (chi chiama spegne il primo «su» e
  // l'ultimo «giù»). A risposta riuscita l'ordine della risposta è già a schermo e le schede si rileggono in sottofondo, come in
  // renameDay (nessun avviso rosso se la lettura cade). La richiesta non ha tempo massimo: ripeterla sposta due volte
  // (utils/requestTimeout.js). Chi chiama non la lancia due volte insieme (useMoveOnce). Un rifiuto del server (400, 404 o 409)
  // mostra il suo testo, la rete assente quello della rete; l'ordine a schermo resta com'era.
  const moveDay = async (plan, day, direction) => {
    try {
      const response = await fetch(`${API_BASE_URL}api/workout/reorder_day.php`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ day_id: day.id, direction })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || t('plans.msg.move_day_error'));
      }
      if (Array.isArray(data.days)) setWorkoutPlans((plans) => withDaysInOrder(plans, plan.id, data.days));
      notify(t('plans.msg.days_order_updated'), 'success');
      rereadQuietly('Rilettura delle schede dopo lo spostamento del giorno non riuscita:');
      return true;
    } catch (error) {
      console.error('Error moving the day:', error);
      notify(requestErrorText(error, t, t('plans.msg.move_day_error')), 'error');
      return false;
    }
  };

  const deleteDay = async (day) => {
    try {
      const response = await fetch(`${API_BASE_URL}api/workout/delete_day.php`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ day_id: day.id })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || t('plans.msg.delete_day_error'));
      }
      notify(t('plans.msg.day_deleted'), 'success');
      fetchWorkoutPlans();
      return true;
    } catch (error) {
      notify(requestErrorText(error, t, t('plans.msg.delete_day_error')), 'error');
      return false;
    }
  };

  // `exercise` arriva dalla ricerca esercizi (con planned_sets, rest e notes scelti nel dialog)
  const addExercise = async (dayId, exercise) => {
    try {
      // Non creiamo un nuovo esercizio, ma utilizziamo l'ID dell'esercizio esistente
      // Otteniamo l'ID dell'esercizio selezionato dall'autocomplete
      const selectedExerciseId = exercise.id;

      if (!selectedExerciseId) {
        throw new Error(t('plans.msg.invalid_exercise_id'));
      }

      // Aggiungiamo l'esercizio al giorno di allenamento
      const response = await fetch(`${API_BASE_URL}api/workout/add_exercise.php`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({
          day_id: dayId,
          exercise_id: selectedExerciseId, // Questo è l'ID dell'esercizio dalla tabella gym_exercises
          planned_sets: exercise.planned_sets,
          rest: parseInt(exercise.rest),
          notes: exercise.notes
        })
      });

      const data = await response.json();
      if (response.ok) {
        notify(t('plans.msg.exercise_added'), 'success');
        fetchWorkoutPlans();
        return true;
      }
      throw new Error(data.message);
    } catch (error) {
      notify(requestErrorText(error, t, t('plans.msg.add_exercise_error')), 'error');
      return false;
    }
  };

  const deleteExercise = async ({ dayId, exercise }) => {
    try {
      const response = await fetch(`${API_BASE_URL}api/workout/delete_exercise.php`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({
          day_id: dayId,
          exercise_id: exercise.id
        })
      });

      const data = await response.json();
      if (response.ok) {
        notify(t('plans.msg.exercise_deleted'), 'success');
        fetchWorkoutPlans();
        return true;
      }
      throw new Error(data.message);
    } catch (error) {
      notify(requestErrorText(error, t, t('plans.msg.delete_exercise_error')), 'error');
      return false;
    }
  };

  // Le schede lette dal server, senza toccare lo stato né avvisare: lancia se la lettura non riesce (rete, risposta
  // illeggibile o senza `records`).
  const readPlanRecords = async () => {
    const response = await fetch(`${API_BASE_URL}api/workout/read_plans.php`, {
      method: 'GET',
      credentials: 'include'
    });
    const data = await response.json();
    if (!Array.isArray(data.records)) throw new Error('read_plans senza records');
    return data.records;
  };

  // Rilettura delle schede in sottofondo dopo un'azione già riuscita e già a schermo (l'aggiunta, la rinomina o lo spostamento
  // di un giorno): sostituisce lo stato solo se non è partita un'altra rilettura (di un'azione più recente, anche di quelle di
  // fetchWorkoutPlans) e l'hook è ancora montato; se cade non avvisa e lascia in console `logMessage`.
  const rereadQuietly = (logMessage) => {
    rereadSeqRef.current += 1;
    const seq = rereadSeqRef.current;
    readPlanRecords().then((records) => {
      if (mounted.current && seq === rereadSeqRef.current) setWorkoutPlans(activeFirst(records));
    }).catch((error) => console.error(logMessage, error));
  };

  // Dopo il salvataggio di un esercizio le schede si rileggono in sottofondo. Se la rilettura cade non c'è nessun
  // errore, perché a schermo ci sono già i valori salvati: si ritenta da sola dopo RETRY_DELAYS[0] e poi
  // RETRY_DELAYS[1] ms, poi basta. Se riesce lo stato è quello riletto (il server è la fonte), ma se non contiene la
  // modifica si rilegge dopo 2 s e si avvisa di ricaricare la pagina. Nessuna di queste letture scrive o avvisa se
  // nel frattempo l'hook è smontato o è partita un'altra rilettura (un altro salvataggio, un'azione sui giorni o sugli esercizi, la
  // scheda, «Riprova»): la rilettura più recente arriverà dopo. Limite accettato: se la modifica non si ritrova e subito dopo parte
  // un'altra rilettura, l'avviso giallo (saved_reload) non compare più.
  const rereadAfterUpdate = async (saveId, { dayId, exerciseId, sent }, attempt = 0) => {
    const outdated = () => !mounted.current || saveId !== rereadSeqRef.current;
    if (outdated()) return;
    try {
      const records = await readPlanRecords();
      if (outdated()) return;

      const reread = findExercise(records, dayId, exerciseId);
      if (reread
          && samePlannedSets(sent.planned_sets, reread.planned_sets)
          && reread.rest === sent.rest
          && (reread.notes || '') === (sent.notes || '')) {
        setWorkoutPlans(activeFirst(records));
        return;
      }
      console.error('ERRORE: La modifica non è stata trovata nei dati recuperati!');
      // Riprova il recupero dopo un timeout più lungo
      clearTimeout(retryTimer.current);
      retryTimer.current = setTimeout(async () => {
        if (outdated()) return;
        const later = await readPlanRecords().catch((error) => {
          console.error('Rilettura delle schede dopo la modifica non riuscita:', error);
          return null;
        });
        if (outdated()) return;
        if (later) setWorkoutPlans(activeFirst(later));
        notify(t('plans.msg.saved_reload'), 'warning');
      }, 2000);
    } catch (error) {
      console.error('Rilettura delle schede dopo la modifica non riuscita:', error);
      if (outdated() || attempt >= RETRY_DELAYS.length) return;
      clearTimeout(retryTimer.current);
      retryTimer.current = setTimeout(
        () => rereadAfterUpdate(saveId, { dayId, exerciseId, sent }, attempt + 1),
        RETRY_DELAYS[attempt]
      );
    }
  };

  // Modifica di recupero, note e serie dell'esercizio `{ dayId, exercise }`. `onAnswered` parte una volta sola, appena
  // il server ha risposto (riuscito, rifiutato o senza risposta): chi chiama non deve aspettare altro. Se il server
  // ha salvato, l'esercizio a schermo mostra subito i valori salvati e l'avviso di riuscita; la rilettura delle schede
  // parte in sottofondo e non può più far apparire un errore di salvataggio (vedi rereadAfterUpdate).
  const updateExercise = async ({ dayId, exercise }, { plannedSets, rest, notes }, onAnswered) => {
    // Prepara i dati da inviare, con controlli di tipo
    const exerciseData = {
      day_id: dayId,
      exercise_id: exercise.id,
      planned_sets: plannedSets,
      rest: parseInt(rest) || 0,
      notes: notes || ''
    };
    let answer;
    try {
      // Notifica l'utente che stiamo salvando le modifiche
      notify(t('plans.msg.saving_changes'), 'info');

      const response = await fetch(`${API_BASE_URL}api/workout/update_exercise.php`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify(exerciseData),
        credentials: 'include' // Assicura che i cookie di sessione vengano inviati
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || t('plans.msg.edit_exercise_error'));
      }
      answer = data.workout_exercise;
    } catch (error) {
      console.error('Errore nella modifica dell\'esercizio:', error);
      notify(requestErrorText(error, t, t('plans.msg.edit_exercise_error')), 'error');
      onAnswered();
      return;
    }

    // La risposta del server ha la forma degli esercizi di read_plans.php: se è proprio questo esercizio la si usa,
    // altrimenti i valori inviati.
    const fromServer = answer && answer.id === exercise.id && Array.isArray(answer.planned_sets) ? answer : null;
    const values = fromServer || { planned_sets: exerciseData.planned_sets, rest: exerciseData.rest, notes: exerciseData.notes };
    setWorkoutPlans((plans) => withExerciseValues(plans, dayId, exercise.id, values));
    notify(t('plans.msg.exercise_updated'), 'success');

    rereadSeqRef.current += 1;
    rereadAfterUpdate(rereadSeqRef.current, { dayId, exerciseId: exercise.id, sent: exerciseData });
    // Per ultima: anche se lanciasse, il salvataggio riuscito è già a schermo e la rilettura è partita
    onAnswered();
  };

  // Sposta un esercizio di un posto nel giorno, `direction` è 'up' o 'down'. Risolve true se il server ha spostato l'esercizio
  // (e la sua rilettura è finita: scritta, oppure scartata perché superata o caduta), false se no: primo che va su o ultimo che va giù (nessuna richiesta),
  // rifiuto del server, rete assente. Come moveDay, la pagina non la lancia due volte insieme (useMoveOnce).
  // Riceve il giorno intero e non il suo id perché servono i suoi esercizi per riconoscere il primo e l'ultimo.
  const moveExercise = async (day, exercise, direction) => {
    const index = day.exercises.findIndex((e) => e.id === exercise.id);
    if (direction === 'up' ? index <= 0 : index >= day.exercises.length - 1) return false;

    try {
      const response = await fetch(`${API_BASE_URL}api/workout/reorder_exercise.php`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({
          day_id: day.id,
          exercise_id: exercise.id,
          direction
        }),
        credentials: 'include'
      });

      const data = await response.json();

      if (response.ok) {
        notify(t('plans.msg.order_updated'), 'success');
        await fetchWorkoutPlans();
        return true;
      }
      throw new Error(data.message || t('plans.msg.server_error'));
    } catch (error) {
      console.error(`Errore nel riordinamento (${direction === 'up' ? 'su' : 'giù'}):`, error);
      notify(requestErrorText(error, t, t('plans.msg.move_error')), 'error');
      return false;
    }
  };

  return {
    workoutPlans, plansLoaded, plansError, reloadPlans, account, snackbar, closeSnackbar, notify,
    readGoalAfterDelete, readGoalBeforeAddDay, readGoalBeforeDeleteDay, readGoalBeforeActivate, createPlan, updatePlan, activatePlan, deletePlan,
    addDay, renameDay, moveDay, deleteDay, addExercise, deleteExercise, updateExercise, moveExercise,
  };
}
