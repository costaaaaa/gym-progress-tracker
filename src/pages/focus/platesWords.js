import { platesPerSide, plateGroups, planLoads, readPlateSetup } from '../../utils/plates';
import { DEFAULT_WEIGHT_UNIT, MAX_WEIGHT, fieldToKg, isWeightUnit, kgToDisplay, roundCents } from '../../utils/weightUnit';

// Le parole e i numeri dei dischi, uno solo per la finestra «Dischi», la riga sotto i campi e la riga del recupero.

// Fra due dischi scritti in elenco: il «·» resta attaccato al disco prima (spazio non separabile) e la riga si spezza solo dopo di lui
export const PLATE_LIST_JOIN = ' · ';

// Un peso in kg (come si salva), nell'unità mostrata, a 0,01 e poi al quarto di libbra: lo stesso passaggio per il peso del campo
// e per i pesi delle serie. Vuoto, non valido o zero: null (non c'è un peso da caricare).
const shownWeight = (kg, unit) => {
  if (kg === null || kg === undefined) return null;
  const shown = kgToDisplay(roundCents(kg), unit);
  return shown > 0 ? shown : null;
};
export const typedWeightShown = (weightInput, unit) => shownWeight(fieldToKg(weightInput, unit, MAX_WEIGHT), unit);
export const kgWeightShown = shownWeight;

// La riga dei dischi nel recupero c'è con il bilanciere mostrato (`plates.shown`) e un peso della serie dopo che nell'unità mostrata è
// maggiore di zero. Lo decide solo questa funzione: la pagina del recupero (per il margine) e la riga leggono da qui.
export const restPlatesLineOn = (plates, nextWeightKg, weightUnit) =>
  Boolean(plates?.shown) && kgWeightShown(nextWeightKg, isWeightUnit(weightUnit) ? weightUnit : DEFAULT_WEIGHT_UNIT) !== null;

// I dischi di un lato (dal più grande) come si leggono: da tre uguali in su «3×20», fino a due ognuno per conto suo
export const plateTokens = (plates, number) => plateGroups(plates).map(({ plate, count }) => (count > 1 ? `${count}×${number(plate)}` : number(plate)));

// La frase a parole del risultato di platesPerSide: «Per lato: 2 da 20 kg, 1 da 5 kg», «Solo bilanciere», «Meno del bilanciere»;
// senza risultato (nessun peso) «Scrivi un peso per vedere i dischi.»
export function platesSentence(t, result, number, unit) {
  if (!result) return t('focus.plates.empty');
  if (result.status !== 'plates') return t(result.status === 'below_bar' ? 'focus.plates.below_bar' : 'focus.plates.bar_only');
  const counts = [...new Set(result.plates)].map((plate) => [plate, result.plates.filter((p) => p === plate).length]);
  return t('focus.plates.per_side_aria', { list: counts.map(([plate, n]) => t('focus.plates.aria_item', { n, weight: `${number(plate)} ${unit}` })).join(', ') });
}

// Il bilanciere `barKey` (se non c'è, «Senza bilanciere») e i dischi attivi dell'account
const barAndPlates = (plateSetup, unit, barKey) => {
  const { plates, bars } = readPlateSetup(plateSetup, unit);
  return { bar: bars.find(({ key }) => key === barKey) ?? bars.find(({ key }) => key === 'none'), active: plates };
};

// Il piano dei dischi delle serie allenanti di un esercizio (#149): `plannedKg` sono i pesi previsti in kg, uno per serie allenante
// (null dove non c'è, come li dà getSuggestions); `weights` li porta nell'unità mostrata con lo stesso passaggio del peso del campo,
// `loads` è il carico di ogni serie (planLoads: i dischi che fanno cambiare meno tra una serie e l'altra). Dipende solo dai pesi previsti,
// dal bilanciere, dai dischi attivi e dall'unità: non dal peso scritto né dalle serie fatte. Senza nessun peso previsto: null.
export function plannedPlates(plateSetup, unit, barKey, plannedKg) {
  const weights = plannedKg.map((kg) => kgWeightShown(kg, unit));
  if (weights.every((weight) => weight === null)) return null;
  const { bar, active } = barAndPlates(plateSetup, unit, barKey);
  return { weights, loads: planLoads(weights, bar.weight, active) };
}

// Il bilanciere `barKey` e il risultato per `weight` (nell'unità mostrata). Il punto dove si sceglie il carico: se `weight` è uguale al
// peso previsto della serie allenante in posizione `planIndex` del `plan` (plannedPlates; -1 in riscaldamento) il carico è quello del piano,
// altrimenti i dischi più grandi di platesPerSide. `status` e `missing` restano quelli di platesPerSide (stesso totale per lato).
// `byPlan`: il carico mostrato è quello del piano e non è quello dei dischi più grandi (la finestra «Dischi» lo spiega).
export function platesFor(plateSetup, unit, barKey, weight, { plan = null, planIndex = -1 } = {}) {
  const { bar, active } = barAndPlates(plateSetup, unit, barKey);
  const result = weight === null ? null : platesPerSide(weight, bar.weight, active);
  const planned = plan?.loads[planIndex];
  if (!planned || result?.status !== 'plates' || plan.weights[planIndex] !== weight) return { bar, result, byPlan: false };
  const byPlan = planned.join() !== result.plates.join();
  return { bar, result: byPlan ? { ...result, plates: planned } : result, byPlan };
}
