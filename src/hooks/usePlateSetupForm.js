import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import useFocusField from './useFocusField';
import useSettingSave from '../pages/account/useSettingSave';
import { savePlateSetup } from '../api/plateSetup';
import {
  CUSTOM_MAX, DEFAULT_BAR_WEIGHTS, DEFAULT_PLATES, cleanBarName, nextCustomId, parseBarWeight, readPlateSetup, writePlateSetup,
} from '../utils/plates';
import { DEFAULT_WEIGHT_UNIT, isWeightUnit } from '../utils/weightUnit';
import { formatWeight } from '../utils/weightFormat';

// La bozza della finestra «Bilancieri e dischi»: i dischi accesi e i bilancieri (senza «Senza bilanciere», che non si
// cambia) con il peso e il nome come testo scritto nei campi. Un personalizzato col peso convertito dall'altra unità
// resta `converted` finché non se ne riscrive il peso.
const toDraft = (setup, unit, locale) => {
  const { plates, bars } = readPlateSetup(setup, unit);
  return {
    plates,
    bars: bars.filter(({ key }) => key !== 'none').map(({ weight, ...bar }) => ({ ...bar, weightText: formatWeight(weight, locale, { unit: false }) })),
  };
};

// Il modulo della finestra, nell'unità di peso dell'account (l'altra unità resta com'è): `draft` e gli errori dei campi
// (`errors[chiave] = { weight, name }`, `platesError` per l'ultimo disco), le mosse (`togglePlate`, `setWeight`, `setName`,
// `addCustom`, `removeCustom`, `restore`) e `save()`, che torna true se è riuscito. Il salvataggio non parte con un
// campo non valido (il fuoco va sul primo); se fallisce la bozza resta com'è e `error` ha il testo. `reset()` va chiamata
// all'apertura: riporta la bozza a quello che l'account ha adesso. `fieldRef(nome)` e `focusField(nome)` portano il fuoco
// (campi `weight-<chiave>`, `name-<chiave>`, `add`).
export default function usePlateSetupForm() {
  const { t, i18n } = useTranslation();
  const { user, weightUnit, updateUser } = useAuth();
  const unit = isWeightUnit(weightUnit) ? weightUnit : DEFAULT_WEIGHT_UNIT;
  const locale = i18n.language;
  const { fieldRef, focusField } = useFocusField();
  const { pending, error, save: saveWith, clearOutcome } = useSettingSave({ errorText: t('plates.save_error') });
  const [draft, setDraft] = useState(() => toDraft(user?.plate_setup, unit, locale));
  const [errors, setErrors] = useState({});
  const [platesError, setPlatesError] = useState(false);
  // L'avviso del ripristino (lo legge il lettore di schermo) resta finché non si cambia qualcosa o si salva
  const [restored, setRestored] = useState(false);

  const reset = () => {
    clearOutcome();
    setDraft(toDraft(user?.plate_setup, unit, locale));
    setErrors({});
    setPlatesError(false);
    setRestored(false);
  };

  const changeBar = (key, patch) => {
    setRestored(false);
    setDraft((d) => ({ ...d, bars: d.bars.map((bar) => (bar.key === key ? { ...bar, ...patch } : bar)) }));
  };
  const clearError = (key, field) => setErrors((all) => ({ ...all, [key]: { ...all[key], [field]: undefined } }));

  const togglePlate = (plate) => {
    setRestored(false);
    if (draft.plates.includes(plate)) {
      if (draft.plates.length === 1) {
        setPlatesError(true);
        return;
      }
      setDraft((d) => ({ ...d, plates: d.plates.filter((p) => p !== plate) }));
    } else {
      setDraft((d) => ({ ...d, plates: [...d.plates, plate].sort((a, b) => b - a) }));
    }
    setPlatesError(false);
  };

  const setWeight = (key, text) => {
    changeBar(key, { weightText: text, converted: false });
    clearError(key, 'weight');
  };
  const setName = (key, text) => {
    changeBar(key, { name: text });
    clearError(key, 'name');
  };

  const addCustom = () => {
    if (draft.bars.filter((bar) => bar.custom).length >= CUSTOM_MAX) return;
    // L'id non riusa quello di un personalizzato salvato ed eliminato in questa bozza: le scelte per esercizio che lo citano restano a lui
    const used = [...(user?.plate_setup?.custom ?? []).map(({ id }) => id), ...draft.bars.filter((bar) => bar.custom).map((bar) => bar.key)];
    const key = nextCustomId(used);
    setDraft((d) => ({ ...d, bars: [...d.bars, { key, custom: true, name: '', weightText: '', converted: false }] }));
    focusField(`name-${key}`);
  };

  const removeCustom = (key) => {
    setDraft((d) => ({ ...d, bars: d.bars.filter((bar) => bar.key !== key) }));
    focusField('add');
  };

  // Dischi accesi e pesi del catalogo tornano quelli iniziali; i personalizzati restano
  const restore = () => {
    setDraft((d) => ({
      plates: [...DEFAULT_PLATES[unit]],
      bars: d.bars.map((bar) => (bar.custom ? bar : { ...bar, weightText: formatWeight(DEFAULT_BAR_WEIGHTS[unit][bar.key], locale, { unit: false }) })),
    }));
    setErrors({});
    setPlatesError(false);
    setRestored(true);
  };

  const save = async () => {
    setRestored(false);
    // L'errore di un salvataggio precedente non resta accanto a quello di un campo
    clearOutcome();
    const found = {};
    const config = { plates: draft.plates, bars: [] };
    let first = null;
    for (const bar of draft.bars) {
      const weight = parseBarWeight(bar.weightText, unit);
      const name = bar.custom ? cleanBarName(bar.name) : bar.name;
      // Il nome prima del peso: nel gruppo è il campo più in alto
      if (bar.custom && name === null) { found[bar.key] = { ...found[bar.key], name: true }; first ??= `name-${bar.key}`; }
      if (weight === null) { found[bar.key] = { ...found[bar.key], weight: true }; first ??= `weight-${bar.key}`; }
      config.bars.push({ key: bar.key, custom: bar.custom, name, weight, converted: bar.converted });
    }
    setErrors(found);
    if (first) {
      focusField(first);
      return false;
    }
    const setup = writePlateSetup(user?.plate_setup, unit, config);
    return saveWith('plates', async () => {
      const res = await savePlateSetup(setup);
      if (!res.ok) throw new Error('plate_setup non salvato');
      updateUser({ plate_setup: res.plateSetup, exercise_bars: res.exerciseBars });
    });
  };

  return {
    unit, draft, errors, platesError, error, status: restored ? t('plates.restored') : '', saving: pending !== null,
    togglePlate, setWeight, setName, addCustom, removeCustom, restore, save, reset, clearOutcome: reset, fieldRef,
  };
}
