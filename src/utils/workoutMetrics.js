// ============================================================================
// Utility condivise per il calcolo delle metriche di allenamento.
// Funzioni pure (nessuna dipendenza da React) riusate da Progress.jsx e
// FocusWorkout.jsx per: parsing ripetizioni, 1RM stimato, record personali e
// indice dello storico per esercizio.
// ============================================================================

/**
 * Estrae il numero di ripetizioni da una stringa.
 * Gestisce formati come "10", "10-12" (prende il massimo), "10+2",
 * "1 rest pause a 20", "max". Ritorna 0 se non trova numeri.
 */
// Serie allenante: il riscaldamento (#66) non conta in volume, record, progressi e conteggi.
export const isWorkingSet = (set) => !set?.is_warmup;

// Serie allenanti di una scheda (planned_sets): senza i riscaldamenti. Qui, e non in plannedSets.js, perché questo file è
// puro: la regola del peso suggerito si carica senza i18n.
export const workingOf = (plannedSets) => plannedSets.filter((set) => set.kind === 'working');

export const extractReps = (repsString) => {
  if (repsString === null || repsString === undefined) return 0;

  // Se è già un numero (o stringa numerica), lo ritorniamo
  if (!isNaN(repsString)) {
    return parseInt(repsString, 10) || 0;
  }

  const str = repsString.toString();

  // Casi comuni: "8-10" prende il valore massimo (10)
  if (str.includes('-')) {
    const parts = str.split('-');
    if (parts.length === 2) {
      const max = parseInt(parts[1].trim(), 10);
      if (!isNaN(max)) return max;
    }
  }

  // Estrai i numeri presenti nella stringa e prendi il più grande come stima
  const matches = str.match(/\d+/g);
  if (matches && matches.length > 0) {
    return Math.max(...matches.map((m) => parseInt(m, 10)));
  }

  return 0;
};

/**
 * Stima del massimale (1RM) con la formula di Epley: weight * (1 + reps/30).
 * Ritorna 0 se peso o ripetizioni non sono validi.
 */
export const estimateOneRepMax = (weight, reps) => {
  const w = parseFloat(weight) || 0;
  const r = typeof reps === 'number' ? reps : extractReps(reps);
  if (w <= 0 || r <= 0) return 0;
  return parseFloat((w * (1 + r / 30)).toFixed(1));
};

/**
 * Calcola le statistiche aggregate di un gruppo di set svolti in una sessione.
 * Ritorna { bestWeight, bestOneRM, sessionVolume, bestBodyweightReps }.
 * Il peso può essere 0 (corpo libero, macchinari senza carico): la serie conta se ha
 * ripetizioni; a peso 0 il progresso sono le ripetizioni (bestBodyweightReps).
 */
export const summarizeSets = (sets) => {
  let bestWeight = 0;
  let bestOneRM = 0;
  let sessionVolume = 0;
  let bestBodyweightReps = 0;

  if (Array.isArray(sets)) {
    sets.forEach((set) => {
      if (!isWorkingSet(set)) return;
      const weight = parseFloat(set.weight) || 0;
      const reps = extractReps(set.reps);
      if (reps <= 0) return;
      if (weight === 0 && reps > bestBodyweightReps) bestBodyweightReps = reps;
      if (weight > bestWeight) bestWeight = weight;
      const oneRM = estimateOneRepMax(weight, reps);
      if (oneRM > bestOneRM) bestOneRM = oneRM;
      sessionVolume += weight * reps;
    });
  }

  return { bestWeight, bestOneRM, sessionVolume, bestBodyweightReps };
};

// Sessioni dell'esercizio che l'indice tiene per lo scarico dopo uno stallo (#215)
const RECENT_SESSIONS = 4;

/**
 * Costruisce un indice exercise_id -> statistiche storiche, a partire dai
 * record restituiti da api/workout_history/read.php.
 *
 * I record sono ordinati per data DESC (vedi WorkoutHistory::readAllByUser),
 * quindi il primo che incontriamo per ciascun esercizio è la sessione più
 * recente. Ogni record ha la forma:
 *   { id, date, notes, exercises: [{ exercise_id, name, sets: [...] }] }
 *
 * Ritorna una mappa con, per ogni exercise_id:
 *   { lastSession: { date, sets }, lastDate,
 *     recentSessions: [{ date, sets }] (le ultime quattro, la più recente per prima; lastSession è la prima),
 *     bestWeight, bestOneRM, bestSessionVolume, bestBodyweightReps }
 * dove i "best" rappresentano i record personali considerando TUTTO lo storico.
 */
export const buildExerciseHistoryIndex = (records) => {
  const index = {};
  if (!Array.isArray(records)) return index;

  records.forEach((workout) => {
    const exercises = workout.exercises || [];
    const seen = new Set(); // una sessione per allenamento e per esercizio: vale la prima occorrenza
    exercises.forEach((ex) => {
      const key = ex.exercise_id;
      if (key === undefined || key === null) return;

      if (!index[key]) {
        index[key] = {
          lastSession: null,
          lastDate: null,
          recentSessions: [],
          bestWeight: 0,
          bestOneRM: 0,
          bestSessionVolume: 0,
          bestBodyweightReps: 0,
        };
      }

      const entry = index[key];
      const { bestWeight, bestOneRM, sessionVolume, bestBodyweightReps } = summarizeSets(ex.sets);

      // La prima occorrenza (record più recente) definisce l'ultima sessione
      if (!entry.lastSession) {
        entry.lastSession = { date: workout.date, sets: ex.sets || [] };
        entry.lastDate = workout.date;
      }
      if (!seen.has(key) && entry.recentSessions.length < RECENT_SESSIONS) {
        entry.recentSessions.push({ date: workout.date, sets: ex.sets || [] });
      }
      seen.add(key);

      // I record personali considerano tutto lo storico
      if (bestWeight > entry.bestWeight) entry.bestWeight = bestWeight;
      if (bestOneRM > entry.bestOneRM) entry.bestOneRM = bestOneRM;
      if (sessionVolume > entry.bestSessionVolume) entry.bestSessionVolume = sessionVolume;
      if (bestBodyweightReps > entry.bestBodyweightReps) entry.bestBodyweightReps = bestBodyweightReps;
    });
  });

  return index;
};

/**
 * Confronta i set appena completati per un esercizio con lo storico (PRIMA di
 * questa sessione) e ritorna quali record sono stati battuti.
 * Ritorna { isPR, weight, oneRM, volume, reps } con i valori battuti.
 * isPR segue le regole dei record che danno XP (tests/fixtures/pr_cases.json); il volume no.
 */
export const detectPersonalRecords = (completedSets, historyEntry) => {
  // Senza storico precedente non parliamo di "record" (è una baseline, non
  // qualcosa di battuto): evita di marcare tutto come PR alla prima sessione.
  if (!historyEntry) {
    return { isPR: false, weight: null, oneRM: null, volume: null, reps: null };
  }

  const { bestWeight, bestOneRM, sessionVolume, bestBodyweightReps } = summarizeSets(completedSets);
  const prev = historyEntry;

  const result = {
    weight: bestWeight > prev.bestWeight ? bestWeight : null,
    oneRM: bestOneRM > prev.bestOneRM ? bestOneRM : null,
    volume: sessionVolume > prev.bestSessionVolume ? parseFloat(sessionVolume.toFixed(1)) : null,
    reps: bestBodyweightReps > (prev.bestBodyweightReps || 0) ? bestBodyweightReps : null,
  };
  result.isPR = !!(result.weight || result.oneRM || result.reps);
  return result;
};
