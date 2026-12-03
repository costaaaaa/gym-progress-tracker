// Peso suggerito per serie (#148): per ogni serie allenante della scheda dice se salire o restare, guardando le serie
// allenanti dell'ultima sessione dell'esercizio. Funzione pura, regola e casi (tests/fixtures/suggestion_cases.json)
// uguali nell'altro client.
//
// - La serie allenante k della scheda guarda la k-esima serie allenante dell'ultima volta; l'obiettivo è quello di oggi.
// - Un blocco sono le serie dell'ultima volta fatte con lo stesso peso come lo vede l'utente (anche non vicine). Sale se
//   tutte le sue serie con un obiettivo l'hanno raggiunto (intervallo: il massimo; numero fisso: quel numero), altrimenti resta.
// - A cedimento non c'è criterio: la serie segue il suo blocco; un blocco di sole serie a cedimento resta senza criterio.
// - Le serie della scheda oltre quelle fatte l'ultima volta sono del blocco dell'ultima serie fatta e, con un obiettivo
//   numerico (anche se il blocco ha solo cedimenti), contano come non raggiunte: quel blocco resta. Se resta solo per
//   questo, il suggerimento porta `fewerSets: true` e il client dice il motivo. Le serie in più si ignorano.
// - Il numero c'è solo dove lo scatto è standard (bilanciere, multipower, manubri); altrove solo «sali di uno scatto».
// File puro: niente import che arrivi a i18n o a React.

import { isWorkingSet, workingOf } from './workoutMetrics';
import { MAX_WEIGHT, inputToKg, kgToDisplay, roundCents } from './weightUnit';

export const SUGGESTION = {
  UP: 'up', // sali, col peso nuovo
  UP_STEP: 'up_step', // sali di uno scatto: il numero lo scrive l'utente
  STAY: 'stay', // resta: l'obiettivo non è stato raggiunto in tutto il blocco (`fewerSets`: solo perché la scheda ha più serie)
  STAY_NO_CRITERION: 'stay_no_criterion', // resta: nel blocco non c'è nessun obiettivo numerico, niente da confrontare
};

const LB_STEP = 5;
const LIGHT_DUMBBELL_KG = 10; // sotto: +1 kg, da qui in su: +2 kg
const BARBELL_STEP_KG = 2.5;

// Peso (kg) della serie dopo un aumento, null se per questo attrezzo non c'è uno scatto standard o se supererebbe il massimo.
// In libbre lo scatto si somma al peso mostrato (al quarto di libbra) e si riconverte: a schermo il peso è pulito.
const raisedWeight = (lastKg, equipment, unit) => {
  const dumbbell = equipment === 'manubri';
  if (!dumbbell && equipment !== 'bilanciere' && equipment !== 'multipower') return null;
  let kg;
  if (unit === 'lb') kg = inputToKg(kgToDisplay(lastKg, 'lb') + LB_STEP, 'lb');
  else if (dumbbell) kg = roundCents(lastKg + (lastKg < LIGHT_DUMBBELL_KG ? 1 : 2));
  else kg = roundCents(lastKg + BARBELL_STEP_KG);
  return kg !== null && kg <= MAX_WEIGHT ? kg : null;
};

const kgOf = (set) => parseFloat(set.weight) || 0;

// Un suggerimento per ogni serie allenante di `plannedSets`: null = niente da suggerire, altrimenti
// { type, suggestedKg (null senza numero), lastKg (il peso della prima serie del suo blocco l'ultima volta) }, più
// `fewerSets: true` su uno `stay` che c'è solo per le serie mancanti (nessuna serie fatta del blocco ha mancato l'obiettivo).
// `lastSets`: serie dell'ultima sessione (riscaldamenti compresi, si scartano); `equipment`: slug dell'attrezzo; `unit`: 'kg' | 'lb'.
export const suggestSets = ({ lastSets, plannedSets, equipment, unit }) => {
  const planned = workingOf(plannedSets ?? []);
  const last = Array.isArray(lastSets) ? lastSets.filter(isWorkingSet) : [];
  if (last.length === 0) return planned.map(() => null);

  // Blocchi per peso come lo vede l'utente nella sua unità (in libbre due kg diversi possono mostrarsi uguali)
  const blocks = new Map();
  const blockOf = (set) => {
    const key = kgToDisplay(kgOf(set), unit);
    if (!blocks.has(key)) blocks.set(key, { kg: kgOf(set), judged: 0, reached: true, missing: false });
    return blocks.get(key);
  };

  // Solo le serie che hanno una compagna in scheda formano i blocchi: quelle in più dell'ultima volta si ignorano
  const paired = Math.min(planned.length, last.length);
  for (let k = 0; k < paired; k += 1) {
    const block = blockOf(last[k]);
    if (!planned[k].to_failure) {
      block.judged += 1;
      if (!(parseInt(last[k].reps, 10) >= planned[k].reps_max)) block.reached = false;
    }
  }
  // Serie in scheda senza corrispondente: del blocco dell'ultima serie fatta, non raggiunte (se hanno un obiettivo numerico)
  if (planned.length > last.length) {
    if (planned.slice(paired).some((set) => !set.to_failure)) blockOf(last[last.length - 1]).missing = true;
  }

  return planned.map((_, k) => {
    const block = blockOf(last[Math.min(k, last.length - 1)]);
    const lastKg = block.kg;
    if (lastKg <= 0) return null;
    if (block.judged === 0 && !block.missing) return { type: SUGGESTION.STAY_NO_CRITERION, suggestedKg: lastKg, lastKg };
    if (!block.reached) return { type: SUGGESTION.STAY, suggestedKg: lastKg, lastKg };
    if (block.missing) return { type: SUGGESTION.STAY, suggestedKg: lastKg, lastKg, fewerSets: true };
    const raised = raisedWeight(lastKg, equipment, unit);
    return raised === null
      ? { type: SUGGESTION.UP_STEP, suggestedKg: null, lastKg }
      : { type: SUGGESTION.UP, suggestedKg: raised, lastKg };
  });
};

// Ripetizioni che una serie allenante chiede in scheda: il massimo dell'intervallo o il numero fisso; a cedimento il minimo.
// null se non c'è un numero (cedimento senza minimo).
const askedReps = (set) => {
  const reps = set.to_failure ? set.reps_min : set.reps_max;
  return Number.isFinite(reps) ? reps : null;
};

// Peso (kg, come testo) con cui partire alla serie allenante `workingIndex`, preso dalle serie già fatte in questa sessione dello
// stesso blocco: vale la più recente che chiedeva almeno le ripetizioni di questa (le stesse o di più); vuoto se nessuna.
// Il peso di una serie che chiedeva meno ripetizioni non passa a una che ne chiede di più. Se una delle due serie non ha un numero
// di ripetizioni (cedimento senza minimo) la condizione non si applica a quella coppia e il peso passa.
// `suggestions`: l'uscita di suggestSets; `plannedSets`: le serie della scheda, le stesse date a suggestSets;
// `done`: [{ workingIndex, weight }] nell'ordine in cui si sono fatte.
export const doneWeightInBlock = (suggestions, plannedSets, workingIndex, done) => {
  const block = suggestions[workingIndex];
  if (!block) return '';
  const planned = workingOf(plannedSets ?? []);
  const asked = planned[workingIndex] ? askedReps(planned[workingIndex]) : null;
  const match = [...done].reverse().find((set) => {
    if (suggestions[set.workingIndex]?.lastKg !== block.lastKg) return false;
    const from = planned[set.workingIndex] ? askedReps(planned[set.workingIndex]) : null;
    return asked === null || from === null || asked <= from;
  });
  return match ? String(match.weight) : '';
};
