import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { isModuleActive } from '../../hooks/useModule';
import { fieldToKg, fieldToKgText, weightToField } from '../../utils/weightUnit';
import { API_BASE_URL } from '../../config';
import { requestErrorText } from '../../utils/requestError';
import { hapticFeedback } from '../../utils/vibration';
import { buildExerciseHistoryIndex, detectPersonalRecords } from '../../utils/workoutMetrics';
import { plannedOf } from '../../utils/plannedSets';
import { suggestSets, doneWeightInBlock } from '../../utils/weightSuggestion';
import {
  FEATURE_SESSION_EDIT, MAX_WEIGHT, slotWeight, totalSlots, setSlot, skipWarmup,
  isValidReps, repsNeedConfirm, plannedSetAt, slotTechnique, isCurrentDraft,
  numberedSets, groupsInExecutionOrder, withWarmupRule, buildSessionEntry, swapExercise, insertExercise,
  newIdempotencyKey, draftIdempotencyKey, editSet, restNextWeight, slotTarget, savedSetIdsOf
} from '../../utils/focusSession';
import { celebrate, celebratePR, celebrateStreak, celebrateLevelUp } from '../../utils/celebrate';
import { track } from '../../utils/analytics';
import { currentTimeZone, moveToZoneDay, zoneClock } from '../../utils/workoutTime';
import i18n from '../../i18n';
import { DRAFT_STORAGE_KEY } from '../../utils/focusDraft';
import { isSelectableTechnique } from '../../utils/intensityTechniques';
import { isToolOn } from '../../utils/focusTools';
import { focusTitle, leaveTextField } from '../../utils/focus';
import { afterKeyboardCloses, isScreenChanging, setScreenChanging, useAfterKeyboard } from './useKeyboard';
import { barExists, exerciseBar } from '../../utils/plates';
import { plannedPlates } from './platesWords';
import { bestRecentOneRepMax } from '../../utils/percentTable';
import { isPlainObject } from '../../utils/isPlainObject';
import { useSaveFocusTool } from '../../hooks/useSaveFocusTool';
import { correctSavedSet } from '../../api/setCorrection';

// Dissolvenza dell'esercizio che esce, prima di mostrare quello nuovo
const EXERCISE_FADE_MS = 200;

// Tecnica con cui parte la serie: quella della scheda, solo se si può ancora scegliere (una tecnica tolta: nessuna)
const startTechnique = (exercise, index) => {
  const technique = slotTechnique(exercise, index);
  return isSelectableTechnique(technique) ? technique : '';
};

// Stato e transizioni di Focus Mode (loading -> select_day o resume_prompt -> workout <-> rest_timer -> summary).
// Restituisce le props di ogni fase, come useFocusSession del mobile.
export default function useFocusSession() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // Giorno proposto dalla Home («Inizia»): dallo stato della navigazione, letto quando arrivano i piani
  const location = useLocation();
  const suggestedDayId = location.state?.suggestedDayId ?? null;
  const suggestedDayRef = useRef(suggestedDayId);
  // Solo un giorno nuovo la cambia: tolto dallo stato della navigazione (vedi sotto), resta quello arrivato, per «Riprova» e per la bozza scartata
  if (suggestedDayId !== null) suggestedDayRef.current = suggestedDayId;
  const { isLoggedIn, loading: authLoading, weightUnit, user, updateUser } = useAuth();
  // Senza il modulo Livelli i festeggiamenti di streak, livello e traguardi non si mostrano (il server li conta)
  const levelsOn = isModuleActive(user, 'levels');
  // Strumenti della serie: quattro valori dell'account, accesi se l'account non dice il contrario
  const restTimerOn = isToolOn(user, 'rest_timer');
  const techniqueOn = isToolOn(user, 'technique');
  const suggestedOn = isToolOn(user, 'suggested_weight');
  const platesOn = isToolOn(user, 'plates');
  const saveFocusTool = useSaveFocusTool();

  // ================================================
  // STATE
  // ================================================
  const [phase, setPhase] = useState('loading'); // loading | select_day | workout | rest_timer | summary | resume_prompt
  const [activePlan, setActivePlan] = useState(null);
  const [selectedDayId, setSelectedDayId] = useState('');
  const [selectedDay, setSelectedDay] = useState(null);
  // Indice dello storico per esercizio (ultima sessione + record personali),
  // calcolato dallo storico allenamenti. Usato per il riferimento "Ultima volta"
  // e per il rilevamento dei record (PR) nel riepilogo.
  const [historyIndex, setHistoryIndex] = useState({});
  // «Riprendi» compare prima che arrivi lo storico: se si tocca prima, il campo peso parte senza suggerimento.
  // `initialLoadDone` dice che il caricamento iniziale è finito (anche con storico o account non letti). È uno stato e si
  // alza nel `finally`, dopo `setHistoryIndex`: così `handleResumeDraft` non lo vede vero prima che lo storico sia nello
  // stato (fra `setHistoryIndex` e il `finally` ci sono altri await, ma mai il contrario).
  // `recalcWindowOpen` è vero se la bozza è stata ripresa prima del caricamento e da allora nessuno ha scritto nel campo peso:
  // ogni scrittura lo svuota (tu; il codice quando passa a un'altra serie, salta una serie o entra in un esercizio). Dopo l'ultima
  // serie di un esercizio la scrittura arriva solo con l'ingresso nell'esercizio dopo (200 ms), dopo l'ultima dell'allenamento non
  // arriva: in quei casi l'effetto scrive un campo che non si vede o che viene subito sovrascritto.
  const [initialLoadDone, setInitialLoadDone] = useState(false);
  // L'errore della lettura iniziale (la scelta del giorno lo mostra con «Riprova» al posto di «Nessuna scheda attiva»)
  const [loadError, setLoadError] = useState(null);
  const recalcWindowOpen = useRef(false);

  // Workout state
  const [currentExerciseIndex, setCurrentExerciseIndex] = useState(0);
  const [currentSetIndex, setCurrentSetIndex] = useState(0);
  const [completedSets, setCompletedSets] = useState({});
  // Il campo peso è nell'unità dell'utente; i dati (serie, bozza) sempre in kg. weightOrigin = { text, kg } di un campo
  // precompilato (serie precedente): se l'utente non lo tocca si usano i kg originali, non le libbre a schermo.
  const [weightInput, setWeightInput] = useState('');
  const [weightOrigin, setWeightOrigin] = useState(null);
  const [repsInput, setRepsInput] = useState('');
  const [intensityTechniqueInput, setIntensityTechniqueInput] = useState('');
  const [skippedExercises, setSkippedExercises] = useState([]);
  // Serie saltate per voce di sessione: { [ex.id]: [indice serie, ...] }
  const [skippedSets, setSkippedSets] = useState({});
  // Il bilanciere scelto in questa sessione per gli esercizi (id esercizio → chiave del bilanciere): vince su quello ricordato
  // nell'account, va nella bozza e parte con il salvataggio dell'allenamento
  const [sessionBars, setSessionBars] = useState({});
  // Quando cambiano i bilancieri dell'account, le scelte della sessione per un bilanciere che non c'è più escono (come fa il server con
  // quelle dell'account): un nuovo personalizzato che riceve lo stesso id non deve ritrovarsi gli esercizi scelti per quello eliminato
  const plateSetup = user?.plate_setup;
  useEffect(() => {
    setSessionBars((bars) => {
      const kept = Object.entries(bars).filter(([, key]) => barExists(key, plateSetup));
      return kept.length === Object.keys(bars).length ? bars : Object.fromEntries(kept);
    });
  }, [plateSetup]);
  // Funzioni Plus e Pro abilitate (user/read.php → features): qui solo per mostrare i comandi,
  // il salvataggio lo controlla record_workout.php
  const [features, setFeatures] = useState([]);
  // Storico e account sono dati facoltativi: se una lettura non riesce il Focus si apre lo stesso e si ricorda cosa manca
  // (`missingData`), per l'avviso con «Riprova». `missingFailures` conta le riletture fallite (l'avviso si rilegge a voce a ogni
  // fallimento), `retryingMissing` è la rotella; `retryingMissingRef` è la guardia contro un secondo clic prima del render.
  const [missingData, setMissingData] = useState({ history: false, user: false });
  const [missingFailures, setMissingFailures] = useState(0);
  const [retryingMissing, setRetryingMissing] = useState(false);
  const retryingMissingRef = useRef(false);
  // Quante letture iniziali sono partite. Serve solo a una rilettura fallita di `retryMissingData`: se nel frattempo ne è ripartita una,
  // la fallita non segna la mancanza e vale l'esito della lettura iniziale.
  const initialLoadsStarted = useRef(0);
  // Picker esercizi: null = chiuso, altrimenti { mode: 'swap' | 'add' }
  const [picker, setPicker] = useState(null);
  const [lockedDialog, setLockedDialog] = useState(false);

  // Timer state
  const [timerDuration, setTimerDuration] = useState(0);
  const [timerRemaining, setTimerRemaining] = useState(0);
  const timerRef = useRef(null);
  // Ultimo tocco di ±15 s con tempo rimasto: { seconds: quanto restava, taps: quanti tocchi }; null se nessuno. Lo legge lo stato per i lettori di schermo
  const [restLeftAtTap, setRestLeftAtTap] = useState(null);

  // Summary state
  const [workoutNotes, setWorkoutNotes] = useState('');
  const [startTime, setStartTime] = useState(null);
  // Fuso del dispositivo quando l'allenamento è iniziato: la bozza lo porta con sé, così un viaggio fra l'inizio e il salvataggio non lo cambia
  const [timeZone, setTimeZone] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState(null);
  // Fine allenamento: si fissa all'arrivo nel riepilogo (la durata non cresce più mentre si scrivono le note),
  // alla ripresa di una bozza ferma nel riepilogo e in «già finita». null: si sta ancora allenando
  // (in «già finita»: fine sconosciuta)
  const [endTime, setEndTime] = useState(null);
  // Tempo a pagina chiusa tra il riepilogo e "Riprendi": non è allenamento, la durata lo toglie
  const [pausedMs, setPausedMs] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savedResult, setSavedResult] = useState(null); // streak flags after successful save
  // Id che il server ha dato alle serie salvate: { [riga di scheda]: { [setNumber della serie]: id } }. Vuoto se la risposta non li ha
  const [savedSetIds, setSavedSetIds] = useState({});
  const [shareStats, setShareStats] = useState(null); // card da condividere, null = dialog chiuso

  // UI state
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [confirmQuitDialog, setConfirmQuitDialog] = useState(false);
  const [repsConfirmDialog, setRepsConfirmDialog] = useState(false);
  const [exerciseTransition, setExerciseTransition] = useState(true);
  const [draftToResume, setDraftToResume] = useState(null);
  // Una bozza di una versione vecchia non ha il fuso: vale quello di adesso
  const draftTimeZone = draftToResume ? draftToResume.timeZone || currentTimeZone() : null;
  // Orario dell'ultima serie registrata, o della ripresa dal riepilogo: fine reale di una sessione salvata
  // in ritardo. Mai prima dell'ultima pausa, così si può sottrarre pausedMs senza andare sotto l'inizio
  const [lastActivityAt, setLastActivityAt] = useState(null);
  // Giorno scelto (YYYY-MM-DD) per una bozza vecchia; null = salvataggio normale
  const [retroDate, setRetroDate] = useState(null);
  const [retroDateInput, setRetroDateInput] = useState('');

  useEffect(() => {
    if (phase === 'summary' && !retroDate) setEndTime((prev) => prev || new Date());
  }, [phase, retroDate]);

  // ================================================
  // AUTOSAVE LOGIC
  // ================================================
  useEffect(() => {
    // Salva solo se siamo in una fase attiva di allenamento
    // Salvato l'allenamento la bozza è chiusa: una correzione dopo «Salva» non la riapre
    if (['workout', 'rest_timer', 'summary'].includes(phase) && selectedDay && !savedResult) {
      const draft = {
        activePlan,
        selectedDay,
        selectedDayId,
        completedSets,
        skippedExercises,
        skippedSets,
        sessionBars,
        currentExerciseIndex,
        currentSetIndex,
        workoutNotes,
        startTime,
        timeZone,
        idempotencyKey,
        lastActivityAt,
        pausedMs,
        // Segno del formato con le serie pianificate: una bozza senza viene scartata
        plannedSetsFormat: true,
        // Fine mostrata nel riepilogo, o fissa se già finita: la ripresa riparte da qui
        summaryEndAt: phase === 'summary' ? endTime : null,
        phase: phase === 'rest_timer' ? 'workout' : phase, // Se crasha durante il timer, riprendi dall'esercizio
        timestamp: new Date().getTime()
      };
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    }
  }, [phase, activePlan, selectedDay, selectedDayId, completedSets, skippedExercises, skippedSets, sessionBars, currentExerciseIndex, currentSetIndex, workoutNotes, startTime, timeZone, idempotencyKey, lastActivityAt, pausedMs, endTime, savedResult]);

  const clearDraft = useCallback(() => {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  }, []);

  // ================================================
  // AUTH GUARD
  // ================================================
  useEffect(() => {
    if (!authLoading && !isLoggedIn) {
      navigate('/login');
    }
  }, [isLoggedIn, authLoading, navigate]);

  // ================================================
  // CARICA PIANO ATTIVO E IMPOSTAZIONI UTENTE
  // ================================================
  // Con un giorno solo nella scheda, quel giorno è già scelto, a meno che un giorno sia già
  // scelto (bozza ripresa prima che arrivino i piani). Solo setter: stabile.
  const preselectOnlyDay = useCallback((plan) => {
    if (plan?.days?.length !== 1) return;
    setSelectedDayId((current) => current || plan.days[0].id);
    setSelectedDay((current) => current || plan.days[0]);
  }, []);

  // Il giorno proposto è già scelto, senza che nulla parta: quello della navigazione (la Home, la pagina della scheda) se è della
  // scheda attiva, altrimenti `next_day_id` che il server manda con le schede; un giorno che non è della scheda si ignora. Un giorno
  // già scelto resta (la bozza ripresa prima che arrivino le schede). L'utente può sempre cambiarlo. Solo setter e ref: stabile.
  const preselectProposedDay = useCallback((plan, nextDayId) => {
    const inPlan = (id) => (id === null || id === undefined ? undefined : plan?.days?.find((d) => String(d.id) === String(id)));
    const day = inPlan(suggestedDayRef.current) || inPlan(nextDayId);
    if (!day) return;
    setSelectedDayId((current) => current || day.id);
    setSelectedDay((current) => current || day);
  }, []);

  // Le due letture facoltative: dicono se sono riuscite e, se sì, mettono il dato nello stato. Una `fetch` caduta (rete, tempo
  // massimo), una risposta non riuscita, un corpo che non si legge o senza il dato atteso (`records`, `features`: un array) sono
  // «mancato». Un elenco vuoto è letto: senza allenamenti il server risponde 200 con `records: []`. Solo setter: stabili.
  const readHistory = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}api/workout_history/read.php`, { method: 'GET', credentials: 'include' });
      if (!res.ok) return false;
      const data = await res.json();
      if (!Array.isArray(data?.records)) return false;
      setHistoryIndex(buildExerciseHistoryIndex(data.records));
      return true;
    } catch (e) {
      console.warn('Storico non disponibile per i riferimenti:', e);
      return false;
    }
  }, []);
  const readUser = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}api/user/read.php`, { method: 'GET', credentials: 'include' });
      if (!res.ok) return false;
      const data = await res.json();
      if (!Array.isArray(data?.features)) return false;
      setFeatures(data.features);
      return true;
    } catch (e) {
      console.warn('Dati dell\'account non disponibili:', e);
      return false;
    }
  }, []);

  // useCallback([clearDraft, preselectOnlyDay, preselectProposedDay, readHistory, readUser]): non legge stato reattivo (solo
  // localStorage, setter e funzioni a loro volta stabili), quindi l'effetto sotto si riesegue solo al cambio di isLoggedIn.
  const loadInitialData = useCallback(async () => {
    // Variabile locale, non lo stato `phase`: dopo gli await la closure
    // vedrebbe ancora 'loading' e sovrascriverebbe il prompt di ripresa con
    // 'select_day', facendo perdere la bozza. Stesso pattern del mobile
    // (FocusScreen.jsx).
    let resuming = false;
    initialLoadsStarted.current += 1;
    try {
      // Verifica prima se esiste una bozza
      const savedDraft = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (savedDraft) {
        try {
          const parsed = JSON.parse(savedDraft);
          if (!isCurrentDraft(parsed)) {
            // Bozza di prima delle serie pianificate: gli esercizi hanno un'altra forma, non si riprende
            clearDraft();
          } else if (parsed.selectedDay && parsed.startTime) {
            setDraftToResume(parsed);
            setPhase('resume_prompt');
            resuming = true;
            // Continuiamo comunque il caricamento per avere i dati aggiornati del piano
          }
        } catch (e) {
          console.error("Errore parsing bozza:", e);
          clearDraft();
        }
      }

      // Carica piano attivo, storico allenamenti e impostazioni in parallelo, ognuno per conto suo: solo le schede non lette bloccano
      // il Focus. Storico e account mancati proseguono senza riferimenti e funzioni, con l'avviso (anche nella ripresa della bozza).
      const [plansRead, historyOk, userOk] = await Promise.all([
        fetch(`${API_BASE_URL}api/workout/read_plans.php`, { method: 'GET', credentials: 'include' }).then((res) => ({ res }), (error) => ({ error })),
        readHistory(),
        readUser()
      ]);
      setMissingData({ history: !historyOk, user: !userOk });
      if (plansRead.error) throw plansRead.error;
      const plansRes = plansRead.res;

      if (!plansRes.ok) {
        let errorMessage = i18n.t('focus.error_plans', { status: plansRes.status });
        try {
          const errorData = await plansRes.json();
          errorMessage = errorData.message || errorMessage;
        } catch {
          // Se non è JSON (per esempio il 504 in HTML) il server non ha risposto: il testo del server, non lo stato
          const errorText = await plansRes.text().catch(() => '');
          console.error('Risposta non-JSON dai piani:', errorText);
          // Il tipo è il segnale: per requestErrorText una risposta illeggibile vale «il server non risponde», il messaggio non si vede
          throw new SyntaxError('risposta non JSON');
        }
        throw new Error(errorMessage);
      }
      
      const plansData = await plansRes.json();
      // Letto: l'errore di una lettura precedente non vale più, anche se questa non parte da «Riprova» (in sviluppo, con StrictMode, la lettura iniziale parte due volte)
      setLoadError(null);

      // Trova piano attivo
      if (plansData.records) {
        const active = plansData.records.find(p => p.is_active);
        if (active) {
          setActivePlan(active);
          // Anche con una bozza da riprendere: se l'utente la scarta, prima o dopo l'arrivo dei piani,
          // il giorno unico e quello proposto sono già scelti (Riprendi li sovrascrive)
          preselectOnlyDay(active);
          preselectProposedDay(active, plansData.next_day_id);
          // Se non c'è bozza, vai alla selezione giorno
          if (!resuming) {
            setPhase('select_day');
          }
        } else {
          setSnackbar({ open: true, message: i18n.t('focus.no_active_plan_toast'), severity: 'warning' });
          if (!resuming) {
            setPhase('select_day');
          }
        }
      } else {
        if (!resuming) {
          setPhase('select_day');
        }
      }
    } catch (error) {
      console.error('Errore nel caricamento dati:', error);
      setLoadError(error);
      // Con una bozza da riprendere si vede la ripresa; se viene scartata, la scelta del giorno mostra l'errore con «Riprova»
      if (!resuming) setPhase('select_day');
    } finally {
      setInitialLoadDone(true);
    }
  }, [clearDraft, preselectOnlyDay, preselectProposedDay, readHistory, readUser]);

  // Il giorno proposto vale una volta: letto (la fase non è più 'loading'), si toglie dallo stato della navigazione, che
  // altrimenti sopravvive a ricarica e tasto indietro e preselezionerebbe un suggerimento vecchio.
  useEffect(() => {
    if (suggestedDayId === null || phase === 'loading') return;
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
  }, [suggestedDayId, phase, navigate, location.pathname, location.search]);

  // Dopo la dichiarazione di loadInitialData: l'array di dipendenze viene
  // valutato durante il render (temporal dead zone se fosse sopra).
  useEffect(() => {
    if (isLoggedIn) {
      loadInitialData();
    }
  }, [isLoggedIn, loadInitialData]);

  // ================================================
  // GESTIONE BOZZA
  // ================================================
  // Chiude la bozza vecchia come già finita: vai al riepilogo con il giorno scelto
  const handleResumeDraft = (finishedOn = null) => {
    if (!draftToResume) return;

    const day = draftToResume.selectedDay;

    setActivePlan(draftToResume.activePlan);
    setSelectedDay(day);
    setSelectedDayId(draftToResume.selectedDayId);
    setCompletedSets(draftToResume.completedSets);
    setSkippedExercises(draftToResume.skippedExercises);
    setSkippedSets(draftToResume.skippedSets || {});
    // Una bozza di prima non ha il campo: nessuna scelta
    setSessionBars(isPlainObject(draftToResume.sessionBars) ? draftToResume.sessionBars : {});
    setCurrentExerciseIndex(draftToResume.currentExerciseIndex);
    setCurrentSetIndex(draftToResume.currentSetIndex);
    setWorkoutNotes(draftToResume.workoutNotes);
    setStartTime(new Date(draftToResume.startTime));
    setTimeZone(draftTimeZone);
    setIdempotencyKey(draftIdempotencyKey(draftToResume));
    const lastActivity = draftToResume.lastActivityAt ? new Date(draftToResume.lastActivityAt) : null;
    setLastActivityAt(lastActivity);
    // Le bozze vecchie non hanno summaryEndAt: la fine è l'ultima serie
    const summaryEnd = draftToResume.summaryEndAt ? new Date(draftToResume.summaryEndAt) : lastActivity;
    let paused = draftToResume.pausedMs || 0;
    if (finishedOn) {
      setRetroDate(finishedOn);
      setEndTime(summaryEnd);
    } else if (draftToResume.phase === 'summary' && summaryEnd) {
      // Il tempo da quando si è chiusa a ora è una pausa; la durata riparte da qui
      const resumedAt = new Date();
      paused += Math.max(0, resumedAt - summaryEnd);
      setEndTime(resumedAt);
      setLastActivityAt(resumedAt);
    }
    setPausedMs(paused);

    // Ripristina input correnti
    const currentEx = day.exercises[draftToResume.currentExerciseIndex];
    setRepsInput('');
    setIntensityTechniqueInput(startTechnique(currentEx, draftToResume.currentSetIndex));
    const resumedKg = startWeight(currentEx, draftToResume.currentSetIndex, { doneSets: draftToResume.completedSets[currentEx.id] || [] });
    prefillWeight(resumedKg);
    recalcWindowOpen.current = !initialLoadDone; // dopo prefillWeight, che lo svuota

    setPhase(finishedOn ? 'summary' : (draftToResume.phase || 'workout'));
    setDraftToResume(null);
  };

  // «Riprova» dell'errore di lettura: rotella e lettura iniziale da capo
  const retryInitialLoad = () => {
    setPhase('loading');
    loadInitialData();
  };

  // «Riprova» dell'avviso dei dati mancanti: rilegge solo lo storico e/o l'account che sono mancati, mai le schede. Un secondo clic
  // mentre la rilettura è in corso non fa niente. Se arriva ad allenamento iniziato lo storico si aggiorna e basta: il campo del peso
  // non lo riscrive nessuno (la finestra `recalcWindowOpen` vale solo per il caricamento iniziale). A fine rilettura si aggiornano solo
  // le chiavi rilette, sullo stato di adesso: una lettura iniziale ripartita nel frattempo (il «Riprova» dell'errore che blocca) può
  // aver segnato altro. Una rilettura riuscita toglie la mancanza (il dato è nello stato); una fallita la segna solo se non è
  // ripartita una lettura iniziale, il cui esito vale al suo posto.
  const retryMissingData = async () => {
    if (retryingMissingRef.current) return;
    retryingMissingRef.current = true;
    setRetryingMissing(true);
    const startedAt = initialLoadsStarted.current;
    const { history: rereadHistory, user: rereadUser } = missingData;
    try {
      const [historyOk, userOk] = await Promise.all([
        rereadHistory ? readHistory() : true,
        rereadUser ? readUser() : true
      ]);
      const superseded = startedAt !== initialLoadsStarted.current;
      // La mancanza di una chiave dopo la rilettura, dato lo stato di adesso (`current`)
      const settle = (reread, ok, current) => {
        if (!reread) return current;
        if (ok) return false;
        if (superseded) return current;
        return true;
      };
      setMissingData((current) => ({
        history: settle(rereadHistory, historyOk, current.history),
        user: settle(rereadUser, userOk, current.user)
      }));
      if (!historyOk || !userOk) setMissingFailures((n) => n + 1);
    } finally {
      retryingMissingRef.current = false;
      setRetryingMissing(false);
    }
  };
  const dataNotice = missingData.history || missingData.user
    ? { retrying: retryingMissing, attempt: missingFailures, onRetry: retryMissingData }
    : null;

  const handleDiscardDraft = () => {
    clearDraft();
    setDraftToResume(null);
    setPhase('select_day');
  };

  // ================================================
  // GESTIONE SELEZIONE GIORNO
  // ================================================
  const handleDayChange = (dayId) => {
    setSelectedDayId(dayId);
    const day = activePlan?.days?.find(d => d.id === dayId);
    setSelectedDay(day || null);
  };

  // ================================================
  // RIFERIMENTO ULTIMA SESSIONE (SOVRACCARICO PROGRESSIVO)
  // ================================================
  // Ritorna i set dell'ultima sessione registrata per l'esercizio (o null).
  // Match sul campo catalogo `exercise_id` (non `ex.id` che è il workout_exercise).
  const getLastSession = useCallback((exercise) => {
    if (!exercise) return null;
    const entry = historyIndex[exercise.exercise_id];
    return entry?.lastSession || null;
  }, [historyIndex]);

  // Riempie il campo peso con un peso in kg (stringa), mostrato nell'unità dell'utente
  const prefillWeight = useCallback((kg) => {
    recalcWindowOpen.current = false; // ogni scrittura del campo chiude la finestra del ricalcolo
    const text = weightToField(kg, weightUnit);
    setWeightInput(text);
    setWeightOrigin(text === '' ? null : { text, kg });
  }, [weightUnit]);

  // Un suggerimento per ogni serie allenante dell'esercizio (#148), dall'ultima sessione: sali o resta, a blocchi di serie
  // con lo stesso peso; con le tre sessioni prima (#215) anche lo scarico dopo uno stallo e il ritorno. Con il peso suggerito
  // spento non c'è niente da suggerire: il campo parte vuoto (0 per il corpo libero).
  const getSuggestions = useCallback((exercise) => {
    if (!suggestedOn) return [];
    const [last, ...earlier] = historyIndex[exercise.exercise_id]?.recentSessions ?? [];
    return suggestSets({
      lastSets: last?.sets, earlierSessions: earlier.map((session) => session.sets),
      plannedSets: plannedOf(exercise), equipment: exercise.equipment, unit: weightUnit,
    });
  }, [historyIndex, suggestedOn, weightUnit]);

  // Peso (kg, stringa) con cui parte la serie in posizione `slotIndex`: quello dell'ultima serie già fatta in sessione nello stesso
  // blocco che chiedeva le stesse ripetizioni o più (`doneSets`: le serie fatte dell'esercizio), altrimenti il suggerito per quella
  // serie, altrimenti vuoto (vedi slotWeight e doneWeightInBlock). `current` è il peso della serie appena fatta.
  const startWeight = useCallback((exercise, slotIndex, { doneSets = [], current = '' } = {}) => {
    const suggestions = getSuggestions(exercise);
    const { workingIndex } = setSlot(exercise, slotIndex);
    const done = doneSets.filter((set) => !set.is_warmup)
      .map((set) => ({ workingIndex: setSlot(exercise, set.setNumber - 1).workingIndex, weight: set.weight }));
    return slotWeight(exercise, slotIndex, {
      suggestion: suggestions[workingIndex] ?? null, sameBlockWeight: doneWeightInBlock(suggestions, plannedOf(exercise), workingIndex, done), current,
    });
  }, [getSuggestions]);

  // kg del campo peso (numero, null se non valido) e come stringa per la serie dopo: una volta per render
  const weightKg = fieldToKg(weightInput, weightUnit, MAX_WEIGHT, weightOrigin);
  const weightKgText = fieldToKgText(weightInput, weightUnit, MAX_WEIGHT, weightOrigin);

  const handleStartWorkout = () => {
    if (!selectedDay || !selectedDay.exercises || selectedDay.exercises.length === 0) return;

    // Inizializza
    setCurrentExerciseIndex(0);
    setCurrentSetIndex(0);
    setCompletedSets({});
    setSkippedExercises([]);
    setSkippedSets({});
    setWorkoutNotes('');
    setStartTime(new Date());
    setTimeZone(currentTimeZone());
    setIdempotencyKey(newIdempotencyKey());
    setEndTime(null);
    setPausedMs(0);
    setLastActivityAt(null);
    setRetroDate(null);

    // Peso dall'ultima sessione (sovraccarico progressivo); ripetizioni vuote, la scheda è in grigio
    const firstExercise = selectedDay.exercises[0];
    setRepsInput('');
    setIntensityTechniqueInput(startTechnique(firstExercise, 0));
    prefillWeight(startWeight(firstExercise, 0));

    setPhase('workout');
    hapticFeedback.medium();
  };

  // ================================================
  // ESERCIZIO CORRENTE
  // ================================================
  const currentExercise = selectedDay?.exercises?.[currentExerciseIndex];
  const totalExercises = selectedDay?.exercises?.length || 0;
  // Posizioni dell'esercizio: prima il riscaldamento della scheda, poi le serie allenanti
  const totalSlotsForCurrentExercise = currentExercise ? totalSlots(currentExercise) : 0;
  const currentSlot = currentExercise ? setSlot(currentExercise, currentSetIndex) : null;
  const currentExerciseSets = completedSets[currentExercise?.id] || [];

  // Il caricamento iniziale finisce dopo una ripresa fatta prima: se dalla ripresa nessuno ha più scritto nel campo peso
  // (`recalcWindowOpen` è ancora vero) lo si ricalcola per la serie in corso, ora che lo storico c'è. Se la sessione è già
  // andata avanti (serie confermata o saltata, peso scritto) il campo resta com'è e il suggerimento si vede dal bottone.
  // Senza storico (non letto) gli ingressi sono gli stessi della ripresa: il campo non cambia.
  useEffect(() => {
    if (!initialLoadDone || !recalcWindowOpen.current) return;
    recalcWindowOpen.current = false;
    if (currentExercise) {
      prefillWeight(startWeight(currentExercise, currentSetIndex, { doneSets: completedSets[currentExercise.id] || [] }));
    }
    // Solo a caricamento finito: gli altri valori sono quelli di quel render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialLoadDone]);
  // Il cambio esercizio vale finché non è stata fatta nessuna serie (riscaldamento compreso)
  const canSwap = currentExerciseSets.length === 0;
  const currentSkippedSets = skippedSets[currentExercise?.id] || [];
  const canEditSession = features.includes(FEATURE_SESSION_EDIT);

  // Porta il Focus su un esercizio: prima serie, tecnica dal piano, peso dall'ultima sessione.
  // Le ripetizioni partono vuote: la scheda è solo un suggerimento in grigio, da scrivere ogni volta.
  const enterExercise = useCallback((index, exercise) => {
    setCurrentExerciseIndex(index);
    setCurrentSetIndex(0);
    setRepsInput('');
    setIntensityTechniqueInput(startTechnique(exercise, 0));
    prefillWeight(startWeight(exercise, 0));
  }, [startWeight, prefillWeight]);

  // ================================================
  // CONFERMA SERIE
  // ================================================
  // Porta la sessione alla posizione `index` dell'esercizio corrente: peso dato, ripetizioni vuote, tecnica della serie
  const goToSlot = (index, weight) => {
    setCurrentSetIndex(index);
    prefillWeight(weight);
    setRepsInput('');
    setIntensityTechniqueInput(startTechnique(currentExercise, index));
  };

  // La finestra delle ripetizioni alte si apre come le altre: a tastiera chiusa, con il fuoco sul bottone (chiudendosi lo riporta lì: sul
  // campo riaprirebbe la tastiera mentre la schermata cambia). Un secondo tocco nell'attesa non apre né registra niente
  const afterKeyboard = useAfterKeyboard();
  const handleConfirmSet = (event) => {
    if (weightKg === null || !isValidReps(repsInput)) return;
    if (repsNeedConfirm(repsInput, plannedSetAt(currentExercise, currentSetIndex))) {
      afterKeyboard(event.currentTarget, () => setRepsConfirmDialog(true));
      return;
    }
    recordSet();
  };

  const recordSet = () => {
    setRepsConfirmDialog(false);
    hapticFeedback.success();

    const exerciseId = currentExercise.id;
    const { isWarmup } = currentSlot;
    const newSet = withWarmupRule({
      setNumber: currentSetIndex + 1,
      weight: weightKg,
      reps: String(parseInt(repsInput, 10)),
      // Con la tecnica spenta la serie si salva senza, anche se la scheda ne prevedeva una
      intensity_technique: techniqueOn ? intensityTechniqueInput : '',
      is_warmup: isWarmup,
      // Secondi netti dall'inizio (stesso orologio della durata).
      // Non passa da getElapsedSeconds()/netEnd: preferiscono endTime, congelato nel riepilogo, mentre qui serve "adesso"
      seconds_from_start: !startTime ? null : Math.max(0, Math.floor((Date.now() - startTime.getTime() - pausedMs) / 1000))
    });

    setCompletedSets(prev => ({
      ...prev,
      [exerciseId]: [...(prev[exerciseId] || []), newSet]
    }));
    setLastActivityAt(new Date());

    const nextSetIndex = currentSetIndex + 1;

    if (nextSetIndex >= totalSlotsForCurrentExercise) {
      // Tutte le serie completate per questo esercizio
      goToNextExercise();
    } else {
      // Prossima serie
      goToSlot(nextSetIndex, startWeight(currentExercise, nextSetIndex, { doneSets: [...(completedSets[exerciseId] || []), newSet], current: weightKgText }));

      // Avvia timer di recupero se abilitato
      if (restTimerOn && currentExercise.rest > 0) {
        startRestTimer(currentExercise.rest);
      }
    }
  };

  // Corregge una serie già fatta (peso, ripetizioni, tecnica). Prima del salvataggio è solo locale e immediata (non ritorna
  // niente): la bozza si riscrive da sola come per ogni cambio. Dopo, la serie è sul server: si chiede a update_set.php e la
  // serie del riepilogo cambia solo se il server la accetta. Ritorna una promessa che si risolve in { set } (riuscita) o
  // { error } (il modulo resta aperto col messaggio).
  const applyEditSet = (rowId, setNumber, changes) => {
    setCompletedSets(prev => ({ ...prev, [rowId]: editSet(prev[rowId] || [], setNumber, changes) }));
  };
  const handleEditSet = (rowId, setNumber, changes) => {
    if (!savedResult) {
      applyEditSet(rowId, setNumber, changes);
      return undefined;
    }
    // Il riepilogo apre la finestra solo per le serie che hanno il loro id (savedSetIds)
    return correctSavedSet(t, savedSetIds[rowId][setNumber], changes).then((result) => {
      if (!result.error) applyEditSet(rowId, setNumber, changes);
      return result;
    });
  };

  // Correzione fatta dal recupero: il campo della serie dopo è già pronto e nessuno l'ha toccato, quindi si ricalcola come se la
  // serie fosse stata segnata con i valori corretti (stessa chiamata di recordSet, con le serie fatte già corrette). Prima del
  // salvataggio dell'allenamento: il recupero non c'è dopo.
  const handleRestEditSet = (rowId, setNumber, changes) => {
    applyEditSet(rowId, setNumber, changes);
    const edited = editSet(currentExerciseSets, setNumber, changes);
    const justDone = edited.find((set) => set.setNumber === currentSetIndex);
    if (justDone) prefillWeight(startWeight(currentExercise, currentSetIndex, { doneSets: edited, current: String(justDone.weight) }));
    return undefined;
  };

  // ================================================
  // NAVIGAZIONE TRA ESERCIZI
  // ================================================
  // Il cambio di schermata è deciso ma non fatto: aspetta la tastiera chiusa, poi i 200 ms dell'esercizio. In quel tempo la serie è già
  // registrata e i campi sono ancora a schermo: un altro tocco su «Conferma serie», su «Sì, confermo» o sui «Salta» la registrerebbe
  // di nuovo (o salterebbe l'esercizio dopo). `unlessChanging` li ignora; smontato, il cambio non parte.
  const cancelChange = useRef(null);
  useEffect(() => () => {
    cancelChange.current?.();
    setScreenChanging(false);
  }, []);
  // La schermata nuova è a schermo: un bottone in attesa si apre con i dati di quella (qui, non nel timer, perché lì gli stati nuovi non
  // sono ancora disegnati)
  useEffect(() => { setScreenChanging(false); }, [currentExerciseIndex, phase]);
  const unlessChanging = (handler) => (...args) => (isScreenChanging() ? undefined : handler(...args));

  // `keepFocus`: il gesto viene dal menu «⋯» (Salta esercizio, Salta serie), che riporta da solo il fuoco su «⋯»: a cambio fatto il fuoco
  // si sposta sul titolo solo se è tornato in un campo di testo. Altrimenti (conferma della serie) si sposta sempre: il bottone
  // premuto, o il campo che una finestra chiusa ha riportato a fuoco, non devono tenerlo.
  const goToNextExercise = useCallback(({ keepFocus = false } = {}) => {
    setScreenChanging(true);
    const startedAt = Date.now();
    const settleFocus = keepFocus ? leaveTextField : focusTitle;
    // Il fuoco sul titolo adesso, non quando la schermata cambia: con il campo ancora a fuoco la tastiera si chiuderebbe a metà del cambio
    // e la pagina si sposterebbe sotto il dito (il tocco dopo finirebbe su un'altra voce)
    focusTitle();
    // Trova il prossimo esercizio non saltato
    let nextIndex = currentExerciseIndex + 1;
    while (nextIndex < totalExercises && skippedExercises.includes(nextIndex)) {
      nextIndex++;
    }

    // Con la tastiera aperta la schermata nuova compare solo a tastiera chiusa (al più dopo KEYBOARD_WAIT_MS); a tastiera chiusa subito
    const change = () => {
      // Una finestra chiusa nel frattempo (le ripetizioni alte) ha riportato il fuoco sul campo o sul bottone
      settleFocus();
      if (nextIndex >= totalExercises) {
        // Tutti gli esercizi completati → riepilogo
        setPhase('summary');
        return;
      }
      // Transizione animata: i 200 ms contano dal tocco, non dalla chiusura della tastiera
      setExerciseTransition(false);
      const timer = setTimeout(() => {
        settleFocus();
        enterExercise(nextIndex, selectedDay.exercises[nextIndex]);
        setExerciseTransition(true);
      }, Math.max(0, EXERCISE_FADE_MS - (Date.now() - startedAt)));
      cancelChange.current = () => clearTimeout(timer);
    };
    const stopWaiting = afterKeyboardCloses(change);
    if (stopWaiting) cancelChange.current = stopWaiting;
  }, [currentExerciseIndex, totalExercises, skippedExercises, selectedDay, enterExercise]);

  const handleSkipExercise = () => {
    setSkippedExercises(prev => [...prev, currentExerciseIndex]);
    goToNextExercise({ keepFocus: true });
  };

  // Aggiunge posizioni alle serie saltate dell'esercizio corrente
  const addSkippedSets = (indexes) => {
    const exerciseId = currentExercise.id;
    setSkippedSets(prev => ({ ...prev, [exerciseId]: [...(prev[exerciseId] || []), ...indexes] }));
  };

  // Salta solo la serie corrente: non viene registrata e non parte il recupero.
  // Il peso già scritto resta, servirà per la serie dopo.
  const handleSkipSet = () => {
    // workingIndex è -1 in riscaldamento e 0 alla prima serie allenante (= salta esercizio)
    if (currentSlot.workingIndex < 1) return;
    hapticFeedback.light();
    addSkippedSets([currentSetIndex]);
    const nextSetIndex = currentSetIndex + 1;
    if (nextSetIndex >= totalSlotsForCurrentExercise) {
      goToNextExercise({ keepFocus: true });
    } else {
      // Con un suggerimento per la serie dopo il campo riparte da lì (o dal blocco); senza, il peso già scritto resta
      const hasSuggestion = !!getSuggestions(currentExercise)[setSlot(currentExercise, nextSetIndex).workingIndex];
      goToSlot(nextSetIndex, hasSuggestion ? startWeight(currentExercise, nextSetIndex, { doneSets: currentExerciseSets }) : weightKgText);
    }
  };

  // Salta le serie di riscaldamento rimaste: niente recupero, si riparte dalla prima serie allenante
  const handleSkipWarmup = () => {
    if (!currentSlot.isWarmup) return;
    hapticFeedback.light();
    const { skipped, nextIndex } = skipWarmup(currentExercise, currentSetIndex);
    addSkippedSets(skipped);
    goToSlot(nextIndex, startWeight(currentExercise, nextIndex, { doneSets: currentExerciseSets }));
  };

  // ================================================
  // CAMBIO / AGGIUNTA ESERCIZIO (Plus e Pro, solo per questa sessione)
  // ================================================
  // Le modifiche vanno in selectedDay.exercises: bozza, salvataggio, riepilogo e
  // barra di avanzamento le vedono senza altro codice.
  const openPicker = (pickerMode) => {
    if (!canEditSession) {
      setLockedDialog(true);
      return;
    }
    if (pickerMode === 'swap' && !canSwap) {
      setSnackbar({ open: true, message: t('focus.swap_only_before_sets'), severity: 'info' });
      return;
    }
    setPicker({ mode: pickerMode });
  };

  const handlePickExercise = (catalogEx, opts) => {
    const exercises = selectedDay.exercises;
    if (picker.mode === 'swap') {
      const swapped = swapExercise(exercises, currentExerciseIndex, catalogEx);
      setSelectedDay({ ...selectedDay, exercises: swapped });
      enterExercise(currentExerciseIndex, swapped[currentExerciseIndex]);
      setSnackbar({ open: true, message: t('focus.swapped_to', { name: catalogEx.name }), severity: 'success' });
    } else {
      const entry = buildSessionEntry(catalogEx, opts);
      const position = opts.position === 'end' ? exercises.length : currentExerciseIndex + 1;
      setSelectedDay({ ...selectedDay, exercises: insertExercise(exercises, position, entry) });
      setSnackbar({
        open: true,
        message: t(opts.position === 'end' ? 'focus.added_end' : 'focus.added_after', { name: catalogEx.name }),
        severity: 'success'
      });
    }
    hapticFeedback.medium();
    setPicker(null);
  };

  // Feedback aptico extra quando si entra nel riepilogo con almeno un record personale
  useEffect(() => {
    if (phase !== 'summary' || !selectedDay) return;
    const hasPR = selectedDay.exercises?.some((ex) => {
      const sets = completedSets[ex.id];
      if (!sets || sets.length === 0) return false;
      return detectPersonalRecords(sets, historyIndex[ex.exercise_id]).isPR;
    });
    if (hasPR) {
      hapticFeedback.success();
      celebratePR();
    }
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // ================================================
  // TIMER DI RECUPERO
  // ================================================
  const runCountdown = () => {
    if (timerRef.current) clearInterval(timerRef.current);

    timerRef.current = setInterval(() => {
      setTimerRemaining(prev => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          timerRef.current = null;
          hapticFeedback.warning();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const startRestTimer = (durationSeconds) => {
    setTimerDuration(durationSeconds);
    setTimerRemaining(durationSeconds);
    setRestLeftAtTap(null);
    setPhase('rest_timer');
    runCountdown();
  };

  // ±15 s: cambiano solo il recupero in corso. Il tempo già passato resta, quindi la durata segue i secondi rimasti.
  // A zero il conto si ferma (senza vibrazione, che è solo dello scadere naturale) e la schermata resta; da zero +15 lo fa ripartire.
  // La durata non scende sotto 1: azzerato prima che passi un secondo, il recupero risulta comunque finito (anello pieno, annuncio).
  const handleAdjustTimer = (delta) => {
    const next = Math.max(0, timerRemaining + delta);
    if (next === timerRemaining) return;
    setTimerDuration(Math.max(1, timerDuration + next - timerRemaining));
    setTimerRemaining(next);
    setRestLeftAtTap(prev => (next > 0 ? { seconds: next, taps: (prev?.taps ?? 0) + 1 } : null));
    if (next === 0) {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
    } else if (!timerRef.current) {
      // Fermo (dopo lo zero): riparte. Con il conto in corso il secondo in corso non si perde
      runCountdown();
    }
  };

  const handleSkipTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setTimerRemaining(0);
    setRestLeftAtTap(null);
    setPhase('workout');
  };

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  // Fine al netto delle pause: da qui si ricavano durata, riepilogo e fine salvata.
  // null: già finita con fine sconosciuta
  const netEnd = () => {
    const end = endTime || (retroDate ? null : new Date());
    return end ? end.getTime() - pausedMs : null;
  };

  // Inizio del cronometro in allenamento: l'inizio spostato delle pause, così riparte dalla durata già fatta
  const clockStart = startTime ? new Date(startTime.getTime() + pausedMs) : null;

  // Tempo totale allenamento
  const getElapsedSeconds = () => {
    const end = netEnd();
    if (!startTime || end === null) return 0;
    return Math.floor((end - startTime) / 1000);
  };

  const getElapsedTime = () => {
    if (!startTime) return '00:00';
    const elapsed = getElapsedSeconds();
    const mins = Math.floor(elapsed / 60);
    const secs = elapsed % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Inizio che si salva: con un giorno scelto è lo stesso orario del luogo, spostato su quel giorno
  const savedStart = startTime && retroDate ? new Date(moveToZoneDay(startTime, retroDate, timeZone)) : startTime;

  // Sessione salvata in ritardo: inizio e fine spostati sul giorno scelto, stesso orario e stessa durata
  const retroPayload = () => {
    const shift = savedStart.getTime() - startTime.getTime();
    const end = netEnd();
    return {
      backdated: true,
      time_zone: timeZone,
      start_time: savedStart.toISOString(),
      ended_at: end === null ? null : new Date(end + shift).toISOString(),
    };
  };

  // ================================================
  // SALVATAGGIO ALLENAMENTO
  // ================================================
  // Dopo il salvataggio l'account in memoria ha le scelte dei bilancieri, senza ricaricare la pagina: stessa regola del server, solo gli
  // esercizi con almeno una serie salvata e i bilancieri che l'account ha (una scelta per un esercizio saltato, o per un bilanciere
  // eliminato nel frattempo, non entra)
  const rememberBars = (records) => {
    const saved = new Set(records.map((record) => String(record.exercise_id)));
    const kept = Object.fromEntries(Object.entries(sessionBars).filter(([id, key]) => saved.has(id) && barExists(key, user?.plate_setup)));
    if (Object.keys(kept).length > 0) updateUser({ exercise_bars: { ...user?.exercise_bars, ...kept } });
  };

  const handleSave = async () => {
    setSaving(true);

    try {
      // Costruisci workout_records nel formato atteso dal backend
      const workoutRecords = [];
      // Di ogni record, nello stesso ordine: la serie del Focus a cui appartiene [riga di scheda, setNumber]
      const recordSets = [];

      groupsInExecutionOrder(completedSets).forEach(([exerciseId, sets]) => {
        // Trova l'esercizio per ottenere l'exercise_id originale
        const exercise = selectedDay.exercises.find(e => e.id.toString() === exerciseId.toString());
        if (!exercise) return;

        // set_number consecutivi: le serie saltate non lasciano buchi
        numberedSets(sets).forEach(set => {
          workoutRecords.push({
            exercise_id: exercise.exercise_id,
            exercise_name: exercise.exercise_name,
            weight: set.weight,
            reps: set.reps,
            intensity_technique: set.intensity_technique,
            is_warmup: set.is_warmup,
            day_id: selectedDayId,
            set_number: set.set_number,
            seconds_from_start: set.seconds_from_start ?? null
          });
          recordSets.push([exerciseId, set.setNumber]);
        });
      });

      if (workoutRecords.length === 0) {
        setSnackbar({ open: true, message: t('focus.nothing_to_save'), severity: 'warning' });
        setSaving(false);
        return;
      }

      const response = await fetch(`${API_BASE_URL}api/workout/record_workout.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          workout_records: workoutRecords,
          notes: workoutNotes || '',
          idempotency_key: idempotencyKey,
          // Le scelte dei bilancieri: il server tiene solo gli esercizi con serie salvate; un invio ripetuto porta la stessa mappa
          ...(Object.keys(sessionBars).length > 0 && { exercise_bars: sessionBars }),
          ...(retroDate ? retroPayload() : {
            time_zone: timeZone,
            start_time: startTime ? startTime.toISOString() : null,
            duration_seconds: startTime ? getElapsedSeconds() : null
          })
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || t('focus.save_error'));
      }

      clearDraft();
      rememberBars(workoutRecords);
      setSavedSetIds(savedSetIdsOf(data.set_ids, recordSets));
      setSavedResult(data);
      // Risposta del primo invio persa: l'allenamento c'era già, nessun XP nuovo da festeggiare
      if (data.already_saved) {
        setSnackbar({ open: true, message: t('focus.already_saved'), severity: 'success' });
        return;
      }
      track('workout_saved');
      if (data.total_sessions === 1) track('first_workout');

      if (!levelsOn) return;

      // Streak/milestone celebration
      if (data.week_completed_now || data.new_longest || data.streak_milestone) {
        hapticFeedback.success();
        celebrateStreak();
      }

      // Coriandoli per il livello nuovo o, in mancanza, per i traguardi
      if (data.leveled_up) {
        celebrateLevelUp();
      } else if (data.unlocked_achievements?.length) {
        celebrate();
      }

    } catch (error) {
      console.error('Errore salvataggio:', error);
      setSnackbar({ open: true, message: requestErrorText(error, t, t('focus.save_error')), severity: 'error' });
    } finally {
      setSaving(false);
    }
  };

  // ================================================
  // QUIT / BACK
  // ================================================
  const handleQuit = () => {
    if (phase === 'workout' || phase === 'rest_timer' || phase === 'summary') {
      setConfirmQuitDialog(true);
    } else {
      navigate('/');
    }
  };

  const confirmQuit = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    clearDraft();
    setConfirmQuitDialog(false);
    navigate('/');
  };

  // ================================================
  // CONTEGGIO TOTALE SERIE COMPLETATE
  // ================================================
  const getTotalCompletedSets = () => {
    return Object.values(completedSets).reduce((total, sets) => total + sets.length, 0);
  };

  // ================================================
  // PROPS DELLE FASI
  // ================================================
  const quitDialog = {
    quitDialogOpen: confirmQuitDialog,
    onCloseQuitDialog: () => setConfirmQuitDialog(false),
    onConfirmQuit: confirmQuit,
    totalCompletedSets: getTotalCompletedSets(),
  };
  const resumePrompt = {
    draftToResume,
    timeZone: draftTimeZone,
    retroDateInput,
    onRetroDateChange: setRetroDateInput,
    onResume: () => handleResumeDraft(),
    onFinished: handleResumeDraft,
    onDiscard: handleDiscardDraft,
    dataNotice,
  };
  const selectDay = {
    activePlan,
    selectedDayId,
    selectedDay,
    onDayChange: handleDayChange,
    onStart: handleStartWorkout,
    onBack: () => navigate('/'),
    onGoToPlans: () => navigate('/schede'),
    loadError,
    onRetry: retryInitialLoad,
    dataNotice,
  };
  const lastDoneSet = currentExercise ? (completedSets[currentExercise.id] || []).at(-1) : undefined;
  // Suggerimento per la serie in corso (null in riscaldamento, spento o senza storico)
  const currentSuggestion = currentSlot && !currentSlot.isWarmup ? getSuggestions(currentExercise)[currentSlot.workingIndex] ?? null : null;
  // La finestra «Dischi» dell'esercizio in corso: c'è con lo strumento acceso e un attrezzo che ha il calcolatore. `barKey` è il bilanciere
  // effettivo (la scelta di questa sessione, poi quella dell'account, poi il predefinito dell'attrezzo); `shown`, la riga dei dischi
  // si vede (bilanciere e multipower da subito, gli altri dopo una scelta): lo stesso per la schermata della serie e per il recupero
  const currentBar = platesOn && currentExercise
    ? exerciseBar(currentExercise.equipment, currentExercise.exercise_id, { ...user?.exercise_bars, ...sessionBars }, user?.plate_setup)
    : null;
  // Il piano dei dischi dell'esercizio in corso (#149): i carichi che fanno cambiare meno dischi tra le serie allenanti, dai pesi previsti
  // (i suggerimenti, in kg) col bilanciere e i dischi attivi. Dipende solo da questi, non dal peso scritto né dalle serie fatte; si
  // rifà quando cambiano loro, non a ogni tasto. Senza peso suggerito o senza storico non c'è piano e i dischi sono i più grandi.
  const platesBarKey = currentBar?.key;
  const plannedKg = useMemo(
    () => (platesBarKey && currentExercise ? getSuggestions(currentExercise).map((suggestion) => suggestion?.suggestedKg ?? null) : []),
    [platesBarKey, currentExercise, getSuggestions],
  );
  const platesPlan = useMemo(
    () => (platesBarKey ? plannedPlates(user?.plate_setup, weightUnit, platesBarKey, plannedKg) : null),
    [platesBarKey, user?.plate_setup, weightUnit, plannedKg],
  );
  const restTimer = {
    timerDuration,
    timerRemaining,
    currentExerciseName: currentExercise?.exercise_name,
    // La serie appena fatta (quella prima della posizione corrente) e la finestra «Serie fatte» per correggerla
    currentExercise,
    currentExerciseSets,
    justDoneSet: phase === 'rest_timer' ? currentExerciseSets.find((set) => set.setNumber === currentSetIndex) : undefined,
    techniqueOn,
    onEditSet: handleRestEditSet,
    nextSet: currentSlot,
    // Serie successiva: la posizione corrente è già quella dopo (goToSlot) e il campo peso è già pronto
    nextWeightKg: phase === 'rest_timer' && currentExercise && currentSetIndex > 0 ? restNextWeight({
      field: weightKgText,
      previous: lastDoneSet?.weight,
      previousIsWarmup: setSlot(currentExercise, currentSetIndex - 1).isWarmup,
      nextIsWarmup: currentSlot?.isWarmup,
      fallbackToPrevious: !currentSuggestion,
    }) : null,
    nextTarget: phase === 'rest_timer' && currentExercise ? slotTarget(currentExercise, currentSetIndex) : '',
    // I dischi da cambiare per la serie dopo: lo stesso bilanciere della schermata della serie. `plan` è il piano dei dischi
    // (platesPlan), `planIndex` la posizione della serie dopo fra le allenanti e `donePlanIndex` quella della serie appena fatta (-1 in
    // riscaldamento o senza serie): ognuna usa il carico del piano solo se il suo peso è il previsto.
    plates: currentBar && {
      barKey: currentBar.key,
      shown: currentBar.shown,
      plan: platesPlan,
      planIndex: currentSlot?.workingIndex ?? -1,
      donePlanIndex: phase === 'rest_timer' && currentExercise && currentSetIndex > 0 ? setSlot(currentExercise, currentSetIndex - 1).workingIndex : -1,
    },
    weightUnit,
    restLeftAtTap,
    onAdjust: handleAdjustTimer,
    onSkip: handleSkipTimer,
  };
  // «Non suggerire più»: spegne lo strumento per l'account e dice se è riuscito; se non riesce resta acceso (l'errore lo mostra
  // la spiegazione). L'avviso di dove si riaccende lo manda la spiegazione a finestra uscita (`onSuggestedOff`).
  const disableSuggested = async () => (await saveFocusTool('suggested_weight', false)).ok;
  const workout = {
    currentExercise,
    techniqueOn,
    // Il miglior 1RM stimato (kg) delle ultime sessioni dell'esercizio in corso, 0 se non c'è: ci sono «Percentuali» nel menu «⋯»
    percentOneRm: currentExercise ? bestRecentOneRepMax(historyIndex[currentExercise.exercise_id]?.recentSessions) : 0,
    plates: currentBar && {
      barKey: currentBar.key,
      shown: currentBar.shown,
      // Il piano dei dischi e la posizione della serie in corso fra le allenanti (-1 in riscaldamento: dischi più grandi)
      plan: platesPlan,
      planIndex: currentSlot?.workingIndex ?? -1,
      onChooseBar: (key) => setSessionBars((bars) => ({ ...bars, [currentExercise.exercise_id]: key })),
    },
    // Nelle serie allenanti, cosa suggerire per la serie in corso ({ type, suggestedKg, lastKg }): null se spento o senza storico
    suggestion: currentSuggestion,
    // «Usa»: il peso suggerito (kg, stringa) nel campo, come il precompilato
    onUseSuggested: prefillWeight,
    onDisableSuggested: disableSuggested,
    onSuggestedOff: () => setSnackbar({ open: true, message: t('focus.suggested.disabled', { tools: t('focus.tools.title') }), severity: 'success' }),
    currentExerciseIndex,
    totalExercises,
    currentSetIndex,
    totalSlotsForCurrentExercise,
    currentSlot,
    currentExerciseSets,
    canSwap,
    currentSkippedSets,
    lastSession: getLastSession(currentExercise),
    exerciseTransition,
    clockStart,
    weightInput,
    weightUnit,
    weightValid: weightKg !== null,
    onWeightChange: (value) => {
      recalcWindowOpen.current = false; // l'hai scritto tu: l'arrivo dello storico non lo cambia più
      setWeightInput(value);
    },
    repsInput,
    onRepsChange: setRepsInput,
    intensityTechniqueInput,
    onIntensityChange: setIntensityTechniqueInput,
    onConfirmSet: unlessChanging(handleConfirmSet),
    onSkipSet: unlessChanging(handleSkipSet),
    onSkipWarmup: handleSkipWarmup,
    onSkipExercise: unlessChanging(handleSkipExercise),
    canEditSession,
    onOpenPicker: openPicker,
    onQuit: handleQuit,
    ...quitDialog,
    repsConfirmOpen: repsConfirmDialog,
    onCloseRepsConfirm: () => setRepsConfirmDialog(false),
    onConfirmReps: unlessChanging(recordSet),
    onEditSet: handleEditSet,
  };
  const summary = {
    weightUnit,
    activePlan,
    selectedDay,
    completedSets,
    historyIndex,
    shareDate: savedStart ? zoneClock(savedStart, timeZone) : null,
    elapsedSeconds: getElapsedSeconds(),
    elapsedTime: getElapsedTime(),
    workoutNotes,
    onNotesChange: setWorkoutNotes,
    saving,
    savedResult,
    savedSetIds,
    levelsOn,
    onSave: handleSave,
    onQuit: handleQuit,
    onGoHome: () => navigate('/'),
    techniqueOn,
    onEditSet: handleEditSet,
    shareStats,
    onOpenShare: setShareStats,
    onCloseShare: () => setShareStats(null),
    ...quitDialog,
  };

  return {
    loading: phase === 'loading' || authLoading,
    phase,
    resumePrompt,
    selectDay,
    restTimer,
    workout,
    summary,
    picker: {
      open: !!picker,
      mode: picker?.mode || 'add',
      currentExercise,
      onClose: () => setPicker(null),
      onPick: handlePickExercise,
    },
    lockedDialog: { open: lockedDialog, onClose: () => setLockedDialog(false) },
    snackbar: { ...snackbar, onClose: () => setSnackbar({ ...snackbar, open: false }) },
  };
}
