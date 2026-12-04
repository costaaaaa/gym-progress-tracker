// Peso suggerito per serie (#148): per ogni serie allenante della scheda dice se salire, restare o scaricare, guardando le
// serie allenanti dell'ultima sessione dell'esercizio e, per lo scarico (#215), delle tre prima. Funzione pura, regola e casi
// (tests/fixtures/suggestion_cases.json) uguali nell'altro client.
//
// - La serie allenante k della scheda guarda la k-esima serie allenante dell'ultima volta; l'obiettivo è quello di oggi.
// - Un blocco sono le serie dell'ultima volta fatte con lo stesso peso come lo vede l'utente (anche non vicine). Sale se
//   tutte le sue serie con un obiettivo l'hanno raggiunto (intervallo: il massimo; numero fisso: quel numero), altrimenti resta.
// - A cedimento non c'è criterio: la serie segue il suo blocco; un blocco di sole serie a cedimento resta senza criterio.
// - Le serie della scheda oltre quelle fatte l'ultima volta sono del blocco dell'ultima serie fatta e, con un obiettivo
//   numerico (anche se il blocco ha solo cedimenti), contano come non raggiunte: quel blocco resta. Se resta solo per
//   questo, il suggerimento porta `fewerSets: true` e il client dice il motivo. Le serie in più si ignorano.
// - Il numero c'è solo dove lo scatto è standard (bilanciere, multipower, manubri); altrove solo «sali di uno scatto».
//
// Scarico dopo uno stallo (#215). Le sessioni sono S1 (l'ultima), S2, S3, S4; ognuna si giudica con gli obiettivi di oggi, con
// la stessa funzione (judgeSession). Un blocco è «mancato» in una sessione se ha almeno una serie con obiettivo numerico e non
// tutte l'hanno raggiunto (il `stay` senza `fewerSets`): i blocchi senza obiettivo numerico e il «resta» dovuto solo alle serie
// mancanti non contano. Il blocco è lo stesso se, nella sua unità, il peso mostrato è lo stesso.
// - Stallo: il blocco a X è mancato in S1, S2 e S3 (tre sessioni di fila, in ognuna c'è un blocco a X). Per le sue serie, al posto
//   di «resta»: «scarica a Y» (bilanciere, multipower, manubri, libbre) o «scarica di uno o due scatti» (senza numero, altri attrezzi).
//   Y = fra i pesi raggiungibili scendendo di scatti a partire da X (X − n · scatto, n ≥ 1) quello più vicino al 90 % di X, a metà
//   strada il più leggero: mai meno di uno scatto sotto X, anche se X non è sulla griglia dell'attrezzo (come raisedWeight, che
//   sale di scatti da X). Scatti: bilanciere e multipower 2,5 kg; libbre (tutti e tre gli attrezzi) 5 lb sul peso mostrato; manubri in
//   kg: i pesi validi del rack sotto X (gli interi fino a 10, poi i pari). Se Y verrebbe sotto il 75 % di X (o 0 o meno: con pesi
//   piccoli lo scatto è troppo grande) non c'è scarico: resta «resta».
// - Ritorno: per la serie k, se il blocco della serie k di S2 (a X) era mancato in S2, S3 e S4 e in S1 tutte le serie nelle posizioni
//   in cui S2 era a X sono a un peso più basso (lo scarico è stato fatto su tutto il blocco in stallo), «torna a X», con il numero
//   per ogni attrezzo e qualunque ripetizione siano state fatte in S1. Le posizioni sono quelle della scheda di oggi: una serie di S1
//   oltre la scheda non conta, dove S1 non ha la serie vale la sua ultima fatta, le serie di S1 in altre posizioni (anche a X, come i
//   back-off) non c'entrano. Se in una di quelle posizioni S1 è a X o sopra, niente «torna a» per quel blocco: ogni blocco di S1 segue
//   la regola normale (e se X è mancato anche in S1, è di nuovo stallo e lo scarico viene riproposto).
//   Le serie di S1 che ricevono «torna a X» stanno nel blocco di S1 al peso scaricato e lì non contano: le altre serie di quel blocco
//   si giudicano senza di loro.
// - Dopo il ritorno vale la regola normale: la sessione di scarico interrompe la fila, per un nuovo stallo servono tre sessioni a X.
// File puro: niente import che arrivi a i18n o a React.

import { isWorkingSet, workingOf } from './workoutMetrics';
import { MAX_WEIGHT, inputToKg, kgToDisplay, roundCents } from './weightUnit';

export const SUGGESTION = {
  UP: 'up', // sali, col peso nuovo
  UP_STEP: 'up_step', // sali di uno scatto: il numero lo scrive l'utente
  STAY: 'stay', // resta: l'obiettivo non è stato raggiunto in tutto il blocco (`fewerSets`: solo perché la scheda ha più serie)
  STAY_NO_CRITERION: 'stay_no_criterion', // resta: nel blocco non c'è nessun obiettivo numerico, niente da confrontare
  DELOAD: 'deload', // scarica a Y: stallo di tre sessioni, col peso nuovo
  DELOAD_STEP: 'deload_step', // scarica di uno o due scatti: stallo, ma lo scatto dell'attrezzo non è noto, il numero lo scrive l'utente
  BACK: 'back', // torna a X: l'ultima volta si è scaricato dopo uno stallo a X
};

const LB_STEP = 5;
const LIGHT_DUMBBELL_KG = 10; // sotto: +1 kg, da qui in su: +2 kg
const BARBELL_STEP_KG = 2.5;

// Lo scatto è standard (e quindi il numero si può scrivere) solo per questi attrezzi
const hasKnownStep = (equipment) => equipment === 'manubri' || equipment === 'bilanciere' || equipment === 'multipower';

// Peso (kg) della serie dopo un aumento, null se per questo attrezzo non c'è uno scatto standard o se supererebbe il massimo.
// In libbre lo scatto si somma al peso mostrato (al quarto di libbra) e si riconverte: a schermo il peso è pulito.
const raisedWeight = (lastKg, equipment, unit) => {
  if (!hasKnownStep(equipment)) return null;
  const dumbbell = equipment === 'manubri';
  let kg;
  if (unit === 'lb') kg = inputToKg(kgToDisplay(lastKg, 'lb') + LB_STEP, 'lb');
  else if (dumbbell) kg = roundCents(lastKg + (lastKg < LIGHT_DUMBBELL_KG ? 1 : 2));
  else kg = roundCents(lastKg + BARBELL_STEP_KG);
  return kg !== null && kg <= MAX_WEIGHT ? kg : null;
};

const kgOf = (set) => parseFloat(set.weight) || 0;

const STALL_SESSIONS = 3; // sessioni di fila con il blocco mancato: lo stallo è in S1-S3 e, il giorno del ritorno, in S2-S4
const DELOAD_FACTOR = 0.9;
const MIN_DELOAD_RATIO = 0.75; // sotto il 75 % di X lo scatto è troppo grande per il peso: niente scarico
const EPSILON = 1e-9;

// Peso dello scarico scendendo di scatti da `weight` (nella sua unità): fra X − n·step (n ≥ 1) quello più vicino al 90 % di X, a metà
// strada il più leggero; quindi mai meno di uno scatto sotto X, anche se X non è sulla griglia dell'attrezzo. Può venire 0 o meno:
// lo scarta deloadedWeight.
const deloadBySteps = (weight, step) => {
  const steps = Math.max(1, Math.floor(((1 - DELOAD_FACTOR) * weight) / step + 0.5 + EPSILON));
  return weight - steps * step;
};

// Manubri in kg: i pesi validi del rack sotto `kg` sono gli interi fino a 10 e poi i pari. Il più vicino al 90 % di `kg` (a metà
// strada il più leggero); 0 se non ce n'è.
const deloadDumbbell = (kg) => {
  const target = kg * DELOAD_FACTOR;
  let best = 0;
  for (let w = 1; w < kg; w += w < LIGHT_DUMBBELL_KG ? 1 : 2) {
    if (best === 0 || Math.abs(w - target) < Math.abs(best - target) - EPSILON) best = w;
  }
  return best;
};

// Peso (kg) dello scarico del blocco a `lastKg`, per un attrezzo con lo scatto noto (il chiamante lo ha già controllato): null se
// lo scarico scenderebbe sotto il 75 % di X (compreso zero o meno: con pesi piccoli lo scatto è troppo grande). In libbre il passo
// si applica al peso mostrato (al quarto di libbra) e si riconverte, come raisedWeight.
const deloadedWeight = (lastKg, equipment, unit) => {
  let kg;
  if (unit === 'lb') kg = inputToKg(deloadBySteps(kgToDisplay(lastKg, 'lb'), LB_STEP), 'lb');
  else if (equipment === 'manubri') kg = deloadDumbbell(lastKg);
  else kg = roundCents(deloadBySteps(lastKg, BARBELL_STEP_KG));
  if (kg === null || kgToDisplay(kg, unit) < MIN_DELOAD_RATIO * kgToDisplay(lastKg, unit) - EPSILON) return null;
  return kg;
};

// Una sessione giudicata con gli obiettivi di oggi: i blocchi (serie con lo stesso peso come lo vede l'utente nella sua unità,
// anche non vicine) e, per ogni blocco, `judged` (serie con un obiettivo numerico), `reached` (le hanno raggiunto tutte il
// massimo/numero fisso) e `missing` (la scheda ha più serie di quelle fatte e il blocco è quello dell'ultima serie fatta).
// `blockAt(k)` è il blocco della serie allenante k della scheda (oltre l'ultima serie fatta, quello dell'ultima), `count` le serie
// allenanti fatte. `skip`: indici delle serie fatte che non entrano nel giudizio dei blocchi (le serie scaricate che ricevono «torna a X»).
// null se la sessione non ha serie allenanti.
const judgeSession = (sessionSets, planned, unit, skip = new Set()) => {
  const sets = Array.isArray(sessionSets) ? sessionSets.filter(isWorkingSet) : [];
  if (sets.length === 0) return null;

  const blocks = new Map();
  const blockOf = (set) => {
    const key = kgToDisplay(kgOf(set), unit);
    if (!blocks.has(key)) blocks.set(key, { kg: kgOf(set), judged: 0, reached: true, missing: false });
    return blocks.get(key);
  };

  // Solo le serie che hanno una compagna in scheda formano i blocchi: quelle in più dell'ultima volta si ignorano
  const paired = Math.min(planned.length, sets.length);
  for (let k = 0; k < paired; k += 1) {
    if (skip.has(k)) continue;
    const block = blockOf(sets[k]);
    if (!planned[k].to_failure) {
      block.judged += 1;
      if (!(parseInt(sets[k].reps, 10) >= planned[k].reps_max)) block.reached = false;
    }
  }
  // Serie in scheda senza corrispondente: del blocco dell'ultima serie fatta, non raggiunte (se hanno un obiettivo numerico)
  if (planned.length > sets.length) {
    if (planned.slice(paired).some((set) => !set.to_failure)) blockOf(sets[sets.length - 1]).missing = true;
  }

  return {
    blocks,
    blockAt: (k) => blockOf(sets[Math.min(k, sets.length - 1)]),
    count: sets.length,
  };
};

// Il blocco ha mancato l'obiettivo in almeno una serie fatta e giudicata (non il solo «resta» per le serie mancanti)
const isMissed = (block) => block !== undefined && block.judged > 0 && !block.reached;

// Il blocco a `key` (peso mostrato) è mancato in `count` sessioni di fila a partire da `from` (tutte presenti, in ognuna c'è un blocco a `key`)
const missedInAll = (sessions, from, count, key) => {
  const run = sessions.slice(from, from + count);
  return run.length === count && run.every((session) => session !== null && isMissed(session.blocks.get(key)));
};

// Per la serie allenante k: se in S2, S3 e S4 il blocco della serie k di S2 (a X) era mancato (stallo) e in S1 tutte le serie delle
// posizioni in cui S2 era a X sono più basse (lo scarico è stato fatto su tutto il blocco in stallo), il peso (kg) di X; altrimenti
// null. Le posizioni sono quelle della scheda di oggi (una serie di S1 oltre la scheda non conta; dove S1 non ha la serie vale la sua
// ultima fatta); le serie di S1 in altre posizioni, anche a X, non c'entrano. `sessions`: S1..S4 giudicate (null dove non ci sono).
const returnWeight = (sessions, k, unit, plannedCount) => {
  const [latest, previous] = sessions;
  if (sessions.length < 1 + STALL_SESSIONS || latest === null || previous === null) return null;
  const block = previous.blockAt(k);
  const key = kgToDisplay(block.kg, unit);
  if (!missedInAll(sessions, 1, STALL_SESSIONS, key)) return null;
  for (let j = 0; j < plannedCount; j += 1) {
    if (kgToDisplay(previous.blockAt(j).kg, unit) === key && kgToDisplay(latest.blockAt(j).kg, unit) >= key) return null;
  }
  return block.kg;
};

// Un suggerimento per ogni serie allenante di `plannedSets`: null = niente da suggerire, altrimenti
// { type, suggestedKg (null senza numero), lastKg (il peso della prima serie del suo blocco l'ultima volta) }, più
// `fewerSets: true` su uno `stay` che c'è solo per le serie mancanti (nessuna serie fatta del blocco ha mancato l'obiettivo).
// `lastSets`: serie dell'ultima sessione (riscaldamenti compresi, si scartano); `earlierSessions`: le sessioni prima, ognuna come
// lista di serie, la più recente per prima (S2, S3, S4; facoltativo: senza, nessuno stallo e nessun ritorno);
// `equipment`: slug dell'attrezzo; `unit`: 'kg' | 'lb'.
export const suggestSets = ({ lastSets, earlierSessions, plannedSets, equipment, unit }) => {
  const planned = workingOf(plannedSets ?? []);
  const sessions = [lastSets, ...(Array.isArray(earlierSessions) ? earlierSessions : [])].map((sets) => judgeSession(sets, planned, unit));
  const [latest] = sessions;
  if (latest === null) return planned.map(() => null);

  // Le serie che ricevono «torna a X» sono scaricate di proposito: non entrano nel giudizio dei blocchi di S1 per le altre serie
  const returns = planned.map((_, k) => returnWeight(sessions, k, unit, planned.length));
  const skipped = new Set(returns.flatMap((weight, k) => (weight === null ? [] : [Math.min(k, latest.count - 1)])));
  const rest = skipped.size === 0 ? latest : judgeSession(lastSets, planned, unit, skipped);

  return planned.map((_, k) => {
    const back = returns[k];
    const latestForK = skipped.has(Math.min(k, latest.count - 1)) ? latest : rest;
    const block = latestForK.blockAt(k);
    const lastKg = block.kg;
    if (lastKg <= 0) return null;
    if (back !== null) return { type: SUGGESTION.BACK, suggestedKg: back, lastKg };
    if (block.judged === 0 && !block.missing) return { type: SUGGESTION.STAY_NO_CRITERION, suggestedKg: lastKg, lastKg };
    if (!block.reached) {
      if (!missedInAll(sessions, 0, STALL_SESSIONS, kgToDisplay(lastKg, unit))) return { type: SUGGESTION.STAY, suggestedKg: lastKg, lastKg };
      if (!hasKnownStep(equipment)) return { type: SUGGESTION.DELOAD_STEP, suggestedKg: null, lastKg };
      const deloaded = deloadedWeight(lastKg, equipment, unit);
      return deloaded === null ? { type: SUGGESTION.STAY, suggestedKg: lastKg, lastKg } : { type: SUGGESTION.DELOAD, suggestedKg: deloaded, lastKg };
    }
    if (block.missing) return { type: SUGGESTION.STAY, suggestedKg: lastKg, lastKg, fewerSets: true };
    const raised = raisedWeight(lastKg, equipment, unit);
    return raised === null
      ? { type: SUGGESTION.UP_STEP, suggestedKg: null, lastKg }
      : { type: SUGGESTION.UP, suggestedKg: raised, lastKg };
  });
};

// Ripetizioni che una serie allenante chiede in scheda: il massimo dell'intervallo o il numero fisso; a cedimento il minimo
// (anche scritte come testo, come per suggestSets). null se non c'è un numero (serie assente o cedimento senza minimo).
const askedReps = (set) => {
  const reps = parseInt(set?.to_failure ? set.reps_min : set?.reps_max, 10);
  return Number.isNaN(reps) ? null : reps;
};

// Due serie sono dello stesso blocco in sessione se hanno lo stesso peso di S1 (`lastKg`) e lo stesso suggerimento (tipo e peso):
// «Torna a X» sul top set e «Sali a Y» sulle serie dopo possono avere lo stesso `lastKg` ma sono blocchi diversi.
const sameBlock = (a, b) => a?.lastKg === b.lastKg && a.type === b.type && a.suggestedKg === b.suggestedKg;

// Peso (kg, come testo) con cui partire alla serie allenante `workingIndex`, preso dalle serie già fatte in questa sessione dello
// stesso blocco: vale la più recente che chiedeva almeno le ripetizioni di questa (le stesse o di più); vuoto se nessuna.
// Se una delle due serie non ha un numero di ripetizioni (cedimento senza minimo) la condizione non si applica a quella coppia
// e il peso passa.
// `suggestions`: l'uscita di suggestSets; `plannedSets`: le serie della scheda, le stesse date a suggestSets;
// `done`: [{ workingIndex, weight }] nell'ordine in cui si sono fatte.
export const doneWeightInBlock = (suggestions, plannedSets, workingIndex, done) => {
  const block = suggestions[workingIndex];
  if (!block) return '';
  const planned = workingOf(plannedSets ?? []);
  const asked = askedReps(planned[workingIndex]);
  const match = [...done].reverse().find((set) => {
    if (!sameBlock(suggestions[set.workingIndex], block)) return false;
    const doneAsked = askedReps(planned[set.workingIndex]);
    return asked === null || doneAsked === null || asked <= doneAsked;
  });
  return match ? String(match.weight) : '';
};
