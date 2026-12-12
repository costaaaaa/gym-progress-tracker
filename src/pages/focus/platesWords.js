import { platesPerSide, plateGroups, readPlateSetup } from '../../utils/plates';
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

// Il bilanciere `barKey` (se non c'è, «Senza bilanciere») e i dischi attivi dell'account, e il risultato per `weight` (nell'unità mostrata)
export function platesFor(plateSetup, unit, barKey, weight) {
  const { plates: active, bars } = readPlateSetup(plateSetup, unit);
  const bar = bars.find(({ key }) => key === barKey) ?? bars.find(({ key }) => key === 'none');
  return { bar, result: weight === null ? null : platesPerSide(weight, bar.weight, active) };
}
