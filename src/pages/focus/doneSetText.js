import { slotLabel } from './slotLabel';
import { setSlot } from '../../utils/focusSession';
import { formatSetText } from '../../i18n/format';
import { techniqueLabel } from '../../i18n/labels';

// Come si scrive una serie già fatta, dove si può correggere (riepilogo, recupero):
// name = «Serie 1», text = «32 kg × 9 · Tecnica» (a schermo), ariaText = «32 kg × 9, Tecnica» (nel nome accessibile).
export const doneSetText = (t, exercise, set, weightUnit) => {
  const setText = formatSetText(set.weight, set.reps, weightUnit);
  const technique = set.intensity_technique ? techniqueLabel(set.intensity_technique) : '';
  return {
    name: slotLabel(t, setSlot(exercise, set.setNumber - 1), 'name'),
    text: technique ? `${setText} · ${technique}` : setText,
    ariaText: technique ? `${setText}, ${technique}` : setText,
  };
};
