// Funzioni pure del Focus Mode per la sessione in corso: riferimento "ultima
// volta" con le tecniche, serie saltate e lista esercizi modificabile (cambio e
// aggiunta valgono solo per questa sessione, la scheda non cambia).
// Stessa logica nell'altro client.

import { isWorkingSet } from './workoutMetrics';
import { DEFAULT_WEIGHT_UNIT, MAX_WEIGHT, formatSetInUnit } from './weightUnit';
import { MAX_WORKING, fromCompact, parseRowTarget, plannedOf, plannedTarget, plannedTechnique, toInt, workingOf } from './plannedSets';

// Funzione Plus e Pro che sblocca cambio e aggiunta (vedi user_features() nel backend)
export const FEATURE_SESSION_EDIT = 'focus_session_edit';

// Peso massimo accettato dal backend (colonna decimal(5,2)): la costante sta in weightUnit.js, che è puro
export { MAX_WEIGHT };

// Peso valido per una serie: 0 compreso (corpo libero, macchinari senza carico)
export const isValidWeight = (value) => {
  const n = parseFloat(value);
  return Number.isFinite(n) && n >= 0 && n <= MAX_WEIGHT;
};

// Ripetizioni massime accettate dal backend (record_workout.php)
export const MAX_REPS = 250;

// Ripetizioni valide per una serie: intero da 1 a MAX_REPS, scritto dall'utente
export const isValidReps = (value) => {
  const s = String(value ?? '').trim();
  if (!/^\d+$/.test(s)) return false;
  const n = parseInt(s, 10);
  return n >= 1 && n <= MAX_REPS;
};

// Oltre questa soglia si chiede conferma, salvo che la scheda preveda di più
export const REPS_CONFIRM_MIN = 30;

// Conferma per ripetizioni insolite: contro i numeri scritti accanto a un altro (9 + 10 = 910).
// Il massimo della scheda è reps_max; a cedimento il minimo; senza numeri 0.
export const repsNeedConfirm = (reps, plannedSet) => {
  const n = parseInt(reps, 10);
  const planned = plannedSet?.to_failure ? plannedSet.reps_min : plannedSet?.reps_max;
  return n > REPS_CONFIRM_MIN && n > (planned ?? 0);
};

export const isBodyweight = (exercise) => exercise?.equipment === 'corpo_libero';

// Serie di riscaldamento della scheda: si sommano alle allenanti (2 risc. + 3 serie = 5 posizioni)
const warmupCount = (exercise) => plannedOf(exercise).length - workingCount(exercise);

// Serie allenanti della scheda
const workingCount = (exercise) => workingOf(plannedOf(exercise)).length;

// Serie pianificata della posizione `slotIndex`: i riscaldamenti vengono prima, come in planned_sets
export const plannedSetAt = (exercise, slotIndex) => plannedOf(exercise)[slotIndex] ?? null;

// Obiettivo in grigio nel campo ripetizioni della posizione: vuoto in riscaldamento
export const slotTarget = (exercise, slotIndex) => plannedTarget(plannedSetAt(exercise, slotIndex));

// Tecnica con cui parte la posizione: quella della sua serie in scheda, vuota in riscaldamento
export const slotTechnique = (exercise, slotIndex) => plannedTechnique(plannedSetAt(exercise, slotIndex));

// Serie di un esercizio aggiunto in sessione: `sets` serie uguali con lo stesso obiettivo, senza
// riscaldamento né tecnica. null se il numero di serie o l'obiettivo non sono validi.
export const addedPlannedSets = (sets, repsText) => {
  const count = toInt(sets, 1, MAX_WORKING);
  const target = parseRowTarget(repsText, false);
  return count === null || target === null ? null : fromCompact({ warmups: 0, sets: count, target, technique: null });
};

// Posizioni di un esercizio nella sessione: prima il riscaldamento, poi le serie allenanti.
// currentSetIndex, le serie saltate e i pallini ragionano su queste posizioni.
export const totalSlots = (exercise) => warmupCount(exercise) + workingCount(exercise);

// Che serie è la posizione `slotIndex`: riscaldamento o allenante, il suo numero (da 1) e il totale
// del suo tipo. workingIndex è l'indice fra le sole allenanti (-1 in riscaldamento): serve alle
// chip "Ultima volta" e al peso iniziale, che parlano solo delle serie allenanti.
export const setSlot = (exercise, slotIndex) => {
  const warmups = warmupCount(exercise);
  if (slotIndex < warmups) return { isWarmup: true, number: slotIndex + 1, total: warmups, workingIndex: -1 };
  return { isWarmup: false, number: slotIndex - warmups + 1, total: workingCount(exercise), workingIndex: slotIndex - warmups };
};

// Peso con cui parte la prima serie senza suggerimento: 0 per i corpo libero (nessuna zavorra), vuoto per gli altri
export const initialWeight = (exercise) => (isBodyweight(exercise) ? '0' : '');

// Peso della serie successiva: i corpo libero mantengono quello appena usato (0 o zavorra)
const nextSetWeight = (exercise, currentWeight) => (isBodyweight(exercise) ? currentWeight : '');

// Peso (kg, testo) con cui parte il campo della serie in posizione `slotIndex`. Il riscaldamento parte vuoto (i corpo libero
// mantengono il peso appena usato). Una serie allenante parte da, nell'ordine:
//  1. `sameBlockWeight`: il peso con cui si è fatta in questa sessione l'ultima serie dello stesso blocco che chiedeva almeno le
//     stesse ripetizioni (vedi doneWeightInBlock), se c'è;
//  2. il peso suggerito per la serie (`suggestion.suggestedKg`); un suggerimento senza numero («Sali di uno scatto») lascia
//     il campo vuoto, per ogni attrezzo, e il peso lo scrive l'utente;
//  3. senza suggerimento: 0 alla prima serie dei corpo libero e il peso appena usato (`current`) alle successive, vuoto per gli altri.
export const slotWeight = (exercise, slotIndex, { suggestion = null, sameBlockWeight = '', current = '' } = {}) => {
  const { isWarmup, workingIndex } = setSlot(exercise, slotIndex);
  if (isWarmup) return slotIndex === 0 ? initialWeight(exercise) : nextSetWeight(exercise, current);
  if (sameBlockWeight !== '') return sameBlockWeight;
  if (suggestion) return suggestion.suggestedKg === null ? '' : String(suggestion.suggestedKg);
  return workingIndex === 0 ? initialWeight(exercise) : nextSetWeight(exercise, current);
};

// Recupero finito: il timer è partito (durata > 0) ed è arrivato a 00:00. Lo leggono la pagina e la finestra «Serie fatte»
// per il loro annuncio.
export const restIsOver = (timerDuration, timerRemaining) => timerDuration > 0 && timerRemaining === 0;

// Secondi come mm:ss (il conto del recupero)
export const clockText = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

// Peso (kg, numero) della serie successiva da mostrare nel recupero, null se non c'è: quello con cui parte il campo; se il
// campo parte vuoto e sia la serie appena fatta sia la successiva sono allenanti, quello della serie appena fatta, tranne se la
// successiva ha un suggerimento senza numero (`fallbackToPrevious` falso): il peso lo scrive l'utente. Zero = nessun peso.
export const restNextWeight = ({ field, previous, previousIsWarmup, nextIsWarmup, fallbackToPrevious = true }) => {
  const fromField = parseFloat(field);
  const kg = Number.isFinite(fromField) ? fromField : (fallbackToPrevious && !previousIsWarmup && !nextIsWarmup ? parseFloat(previous) : NaN);
  return Number.isFinite(kg) && kg > 0 ? kg : null;
};

// Serie dell'ultima sessione per le chip "Ultima volta": [{ label, technique }]
// repsLabel(reps) scrive le ripetizioni di una serie senza peso: il testo lo dà il chiamante (lingua).
export const lastSessionSets = (lastSession, locale, repsLabel, unit = DEFAULT_WEIGHT_UNIT) => {
  if (!lastSession || !Array.isArray(lastSession.sets)) return [];
  return lastSession.sets.filter(isWorkingSet).map((s) => {
    const w = parseFloat(s.weight) || 0;
    return {
      label: w > 0 ? formatSetInUnit(w, s.reps, unit, locale) : repsLabel(s.reps),
      technique: s.intensity_technique || '',
    };
  });
};

// Stato del pallino di una serie: done | skipped | active | pending.
// skipped = indici (0-based) delle serie saltate dell'esercizio corrente.
export const setStatus = (idx, currentSetIndex, skipped = []) => {
  if (skipped.includes(idx)) return 'skipped';
  if (idx < currentSetIndex) return 'done';
  return idx === currentSetIndex ? 'active' : 'pending';
};

// "Salta riscaldamento" dalla posizione `slotIndex`: le serie di riscaldamento rimaste sono
// saltate e si riparte dalla prima serie allenante.
export const skipWarmup = (exercise, slotIndex) => {
  const first = warmupCount(exercise);
  return { skipped: Array.from({ length: first - slotIndex }, (_, i) => slotIndex + i), nextIndex: first };
};

// Chiave contro i doppi invii di record_workout.php: nasce con la sessione, resta nella bozza
// e torna uguale a ogni tentativo di salvataggio, così se la risposta si perde il secondo
// invio non duplica l'allenamento. Il backend accetta 8-64 caratteri [A-Za-z0-9_-].
// Copia identica nell'altro client.
export const newIdempotencyKey = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`;

// Chiave di una bozza ripresa: la sua, o una nuova per le bozze di prima della chiave
export const draftIdempotencyKey = (draft) => draft?.idempotencyKey || newIdempotencyKey();

// Regola di una serie registrata: is_warmup è sempre un booleano e il riscaldamento non ha tecnica.
// Vale per Focus (serie fatta e invio) e per l'inserimento manuale.
export const withWarmupRule = (set) => ({
  ...set,
  is_warmup: !!set.is_warmup,
  intensity_technique: set.is_warmup ? '' : set.intensity_technique,
});

// Set da inviare a record_workout.php per un esercizio: set_number consecutivi
// sulle serie fatte, così le serie saltate non lasciano buchi nel database.
export const numberedSets = (sets = []) => sets.map((set, i) => ({ ...withWarmupRule(set), set_number: i + 1 }));

// Correzione di una serie fatta: nell'elenco `sets` di un esercizio cambia peso (kg), ripetizioni e tecnica della serie
// `setNumber`. Numero, tipo (riscaldamento / allenante) e orario restano; l'elenco e le serie originali non si toccano.
// Una serie che non c'è lascia l'elenco com'è.
export const editSet = (sets, setNumber, { weight, reps, intensity_technique }) => sets.map((set) => (
  set.setNumber === setNumber
    ? withWarmupRule({ ...set, weight, reps: String(parseInt(reps, 10)), intensity_technique })
    : set
));

// Id che il server ha dato alle serie salvate. `setIds` è il campo `set_ids` della risposta di record_workout.php: una voce per
// ogni record inviato, nello stesso ordine (null per uno non salvato). `recordSets`: per ogni record inviato, [riga di scheda,
// setNumber della serie nel Focus]. Ritorna { [riga]: { [setNumber]: id } }. Un elenco che non ha un posto per ogni record lo
// scarta tutto, un id che non è un intero positivo lascia quella serie senza: mai un id abbinato alla serie sbagliata.
export const savedSetIdsOf = (setIds, recordSets) => {
  const ids = {};
  if (!Array.isArray(setIds) || setIds.length !== recordSets.length) return ids;
  recordSets.forEach(([rowId, setNumber], i) => {
    if (!Number.isInteger(setIds[i]) || setIds[i] < 1) return;
    ids[rowId] = { ...ids[rowId], [setNumber]: setIds[i] };
  });
  return ids;
};

// Gruppi di serie (uno per riga di scheda, [id riga, serie]) nell'ordine in cui sono stati iniziati:
// per orario della prima serie, serie del gruppo contigue. I gruppi la cui prima serie è senza orario
// (bozze vecchie, serie confermate nel salvataggio "già finito") vanno in fondo, nell'ordine di prima.
// Qui conta la prima serie perché è lì che l'esercizio è iniziato; la posizione nei Progressi
// (progressOverview.js) usa invece il minimo di tutte le serie e rinuncia se una manca.
export const groupsInExecutionOrder = (completedSets) => {
  const startOf = ([, sets]) => (Number.isFinite(sets[0]?.seconds_from_start) ? sets[0].seconds_from_start : undefined);
  const timed = Object.entries(completedSets).filter((group) => startOf(group) !== undefined);
  const untimed = Object.entries(completedSets).filter((group) => startOf(group) === undefined);
  return [...timed.sort((a, b) => startOf(a) - startOf(b)), ...untimed];
};

// Una bozza si riprende solo nel formato con le serie pianificate (#77): il segno lo scrive
// il salvataggio. Quelle di prima si scartano senza convertirle.
export const isCurrentDraft = (draft) => draft?.plannedSetsFormat === true;

let entrySeq = 0;

// Voce di sessione per un esercizio del catalogo (record di read_all.php).
// L'id è una stringa che non si confonde con gli id numerici di
// gym_workout_exercises: il salvataggio confronta già con String(e.id).
export const buildSessionEntry = (catalogEx, { planned_sets, rest }, extra = {}) => {
  entrySeq += 1;
  return {
    id: `x-${Date.now()}-${entrySeq}`,
    exercise_id: catalogEx.id,
    exercise_name: catalogEx.name,
    muscle_group: catalogEx.muscle_group,
    equipment: catalogEx.equipment || null,
    planned_sets,
    rest: Math.max(0, parseInt(rest, 10) || 0),
    notes: '',
    ...extra,
  };
};

// Cambia l'esercizio in posizione `index` con `catalogEx`: la voce viene sostituita
// (stesse serie pianificate, con tecniche e riscaldamento, e stesso recupero). Il cambio è consentito
// solo prima di iniziare l'esercizio, quindi nessuna serie fatta va persa o attribuita a quello sbagliato.
// In `replaces` resta il nome dell'esercizio di scheda, anche dopo più cambi.
export const swapExercise = (exercises, index, catalogEx) => {
  const current = exercises[index];
  const entry = buildSessionEntry(
    catalogEx,
    { planned_sets: current.planned_sets, rest: current.rest },
    { replaces: current.replaces || current.exercise_name }
  );
  const next = [...exercises];
  next[index] = entry;
  return next;
};

// Inserisce una voce in `position` (oltre la fine = in coda). Si va solo avanti, quindi
// gli indici di skippedExercises sono < esercizio corrente: inserire dopo non li sposta.
export const insertExercise = (exercises, position, entry) => {
  const next = [...exercises];
  next.splice(Math.min(Math.max(0, position), next.length), 0, entry);
  return next;
};
