import { kgToDisplay } from './weightUnit';
import { summarizeSets } from './workoutMetrics';

// La tabella delle percentuali del 1RM (#149): quanto caricare e quante ripetizioni aspettarsi a ogni percentuale. File puro
// (nessun import da i18n, React o dal browser, niente testi: restituisce numeri, le parole le mettono i componenti). Condiviso
// tra i client: stesso file e stesso test. Le percentuali e la formula delle ripetizioni sono quelle del calcolatore del blog.

export const PERCENTS = [100, 95, 90, 85, 80, 75, 70, 65, 60];

// Il 1RM di partenza è il migliore delle ultime quattro sessioni dell'esercizio
export const RECENT_SESSIONS = 4;

// Ripetizioni circa a una percentuale: Epley al contrario, 30 × (100 / p − 1), almeno 1 (al 100% e oltre una sola)
export const repsAtPercent = (percent) => Math.max(1, Math.round(30 * (100 / percent - 1)));

// Attrezzi che si caricano con dischi grandi: il carico si arrotonda a passi più larghi. Per gli altri (anche senza attrezzo) il passo è piccolo.
const BARBELL_LIKE = ['bilanciere', 'multipower'];
const STEPS = { kg: { barbell: 2.5, other: 0.5 }, lb: { barbell: 5, other: 2.5 } };

// Passo di arrotondamento del carico, nell'unità mostrata
export const loadStep = (equipment, unit) => STEPS[unit === 'lb' ? 'lb' : 'kg'][BARBELL_LIKE.includes(equipment) ? 'barbell' : 'other'];

// Le righe della tabella: per ogni percentuale { percent, load, reps }. `oneRmKg` è il 1RM in kg (come si salva); `load` è nell'unità
// mostrata, al multiplo del passo più vicino. Il passo (0,5, 2,5 o 5) è esatto in binario e il carico è un suo multiplo intero: nessun residuo di virgola mobile.
export function percentRows(oneRmKg, equipment, unit) {
  const oneRm = kgToDisplay(oneRmKg, unit);
  const step = loadStep(equipment, unit);
  return PERCENTS.map((percent) => ({
    percent,
    load: Math.round((oneRm * percent) / 100 / step) * step,
    reps: repsAtPercent(percent),
  }));
}

// Il miglior 1RM stimato (kg, 0 se non c'è) delle prime RECENT_SESSIONS sessioni date, le più recenti per prime; ogni sessione ha `sets`.
// Le regole su riscaldamento e serie senza peso o senza ripetizioni sono quelle di summarizeSets, come per i record.
export function bestRecentOneRepMax(sessions) {
  if (!Array.isArray(sessions)) return 0;
  return sessions.slice(0, RECENT_SESSIONS).reduce((best, session) => Math.max(best, summarizeSets(session?.sets).bestOneRM), 0);
}

// Lo stesso per le sessioni di una serie di Progressi (buildExerciseSeries): in ordine di data crescente, ognuna con la sua `bestSet`
// (la serie del suo miglior 1RM, già senza riscaldamento). Si rigirano nell'ordine di bestRecentOneRepMax e si passa dalla stessa regola.
export function bestRecentOneRepMaxOfSeries(sessions) {
  if (!Array.isArray(sessions)) return 0;
  return bestRecentOneRepMax(sessions.map((session) => ({ sets: session.bestSet ? [session.bestSet] : [] })).reverse());
}
