// Peso suggerito per serie (#148): per ogni serie allenante della scheda dice se salire o restare, guardando le serie
// allenanti dell'ultima sessione dell'esercizio. Funzione pura, regola e casi (tests/fixtures/suggestion_cases.json)
// uguali nell'altro client.
//
// - La serie allenante k della scheda guarda la k-esima serie allenante dell'ultima volta; l'obiettivo è quello di oggi.
// - Un blocco sono le serie dell'ultima volta fatte con lo stesso peso (anche non vicine). Sale se tutte le sue serie con
//   un obiettivo l'hanno raggiunto (intervallo: il massimo; numero fisso: quel numero), altrimenti resta.
// - A cedimento non c'è criterio: la serie segue il suo blocco; un blocco di sole serie a cedimento resta.
// - Il numero c'è solo dove lo scatto è standard (bilanciere, multipower, manubri); altrove solo «sali di uno scatto».

import { isWorkingSet } from './workoutMetrics';
import { workingOf } from './plannedSets';
import { MAX_WEIGHT } from './focusSession';
import { inputToKg, kgToDisplay, roundCents } from './weightUnit';

export const SUGGESTION = {
  UP: 'up', // sali, col peso nuovo
  UP_STEP: 'up_step', // sali di uno scatto: il numero lo scrive l'utente
  STAY: 'stay', // resta: l'obiettivo non è stato raggiunto in tutto il blocco
  STAY_NO_CRITERION: 'stay_no_criterion', // resta: serie a cedimento o senza serie corrispondente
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
// { type, suggestedKg (null senza numero), lastKg (il peso dell'ultima volta per quella serie) }.
// `lastSets`: serie dell'ultima sessione (riscaldamenti compresi, si scartano); `equipment`: slug dell'attrezzo; `unit`: 'kg' | 'lb'.
export const suggestSets = ({ lastSets, plannedSets, equipment, unit }) => {
  const planned = workingOf(plannedSets ?? []);
  const last = Array.isArray(lastSets) ? lastSets.filter(isWorkingSet) : [];
  if (last.length === 0) return planned.map(() => null);

  // Solo le serie che hanno una compagna in scheda formano i blocchi: quelle in più dell'ultima volta si ignorano
  const paired = Math.min(planned.length, last.length);
  const blocks = new Map();
  for (let k = 0; k < paired; k += 1) {
    const block = blocks.get(kgOf(last[k])) ?? { judged: 0, reached: true };
    if (!planned[k].to_failure) {
      block.judged += 1;
      if (!(parseInt(last[k].reps, 10) >= planned[k].reps_max)) block.reached = false;
    }
    blocks.set(kgOf(last[k]), block);
  }

  const stay = (type, lastKg) => ({ type, suggestedKg: lastKg, lastKg });
  return planned.map((_, k) => {
    // Più serie in scheda dell'ultima volta: restano al peso dell'ultima serie fatta, senza aumento
    const lastKg = kgOf(last[Math.min(k, last.length - 1)]);
    if (lastKg <= 0) return null;
    if (k >= paired) return stay(SUGGESTION.STAY_NO_CRITERION, lastKg);
    const block = blocks.get(lastKg);
    if (block.judged === 0) return stay(SUGGESTION.STAY_NO_CRITERION, lastKg);
    if (!block.reached) return stay(SUGGESTION.STAY, lastKg);
    const raised = raisedWeight(lastKg, equipment, unit);
    return raised === null
      ? { type: SUGGESTION.UP_STEP, suggestedKg: null, lastKg }
      : { type: SUGGESTION.UP, suggestedKg: raised, lastKg };
  });
};

// La serie allenante `workingIndex` è dello stesso blocco della precedente (stesso peso l'ultima volta, entrambe con un
// suggerimento): il peso appena usato nella precedente vale anche per questa.
export const followsBlock = (suggestions, workingIndex) => {
  const current = suggestions[workingIndex];
  const previous = suggestions[workingIndex - 1];
  return workingIndex > 0 && !!current && !!previous && current.lastKg === previous.lastKg;
};
