import { SUGGESTION } from '../../utils/weightSuggestion';
import { formatWeightInUnit } from '../../utils/weightUnit';
import { intlLocale } from '../../i18n/format';

// Le parole di ogni esito del suggerimento (#148, #215), una mappa sola per la riga sotto i campi e per la finestra che la spiega:
// - `arrow`: la direzione (su, giù, uguale), senza colori per meglio o peggio;
// - `line`: la chiave del testo della riga;
// - `lineShows`: cosa entra nel testo della riga, `'difference'` (di quanto cambia il peso rispetto all'ultima volta), `'weight'`
//   (il peso suggerito) o niente (testo fisso);
// - `explanation`: la chiave del testo della finestra.
// «Resta senza criterio» (cedimento, serie nuova) ha la stessa riga di «resta».
export const SUGGESTION_WORDS = {
  [SUGGESTION.UP]: { arrow: '↑', line: 'focus.suggested.line_delta', lineShows: 'difference', explanation: 'focus.suggested.text_up' },
  [SUGGESTION.UP_STEP]: { arrow: '↑', line: 'focus.suggested.line_up_step', explanation: 'focus.suggested.text_up_step' },
  [SUGGESTION.STAY]: { arrow: '=', line: 'focus.suggested.line_stay', explanation: 'focus.suggested.text_stay' },
  [SUGGESTION.STAY_NO_CRITERION]: { arrow: '=', line: 'focus.suggested.line_stay', explanation: 'focus.suggested.text_stay_no_criterion' },
  [SUGGESTION.DELOAD]: { arrow: '↓', line: 'focus.suggested.line_delta', lineShows: 'difference', explanation: 'focus.suggested.text_deload' },
  [SUGGESTION.DELOAD_STEP]: { arrow: '↓', line: 'focus.suggested.line_deload_step', explanation: 'focus.suggested.text_deload_step' },
  [SUGGESTION.BACK]: { arrow: '↑', line: 'focus.suggested.line_back', lineShows: 'weight', explanation: 'focus.suggested.text_back' },
};

// Il testo che spiega un suggerimento (`suggestion` come lo dà useFocusSession), uno solo per la finestra della riga di #235 e per la
// sezione «Perché» della finestra «Dischi»; il caso «meno serie dell'ultima volta» ha il suo testo
export const explanationText = (t, suggestion, weightUnit) => t(suggestion.fewerSets ? 'focus.suggested.text_stay_fewer' : SUGGESTION_WORDS[suggestion.type].explanation, {
  last: formatWeightInUnit(suggestion.lastKg, weightUnit, intlLocale()),
  next: formatWeightInUnit(suggestion.suggestedKg, weightUnit, intlLocale()),
});
