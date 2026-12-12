import { useRef } from 'react';
import { Box, ButtonBase } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useFocusColors } from './useFocusColors';
import { SUGGESTION } from '../../utils/weightSuggestion';
import { formatWeight } from '../../utils/weightFormat';
import { MAX_WEIGHT, fieldToKg, formatWeightInUnit, kgToDisplay, parseDecimalText, weightUnitLabel } from '../../utils/weightUnit';
import { intlLocale } from '../../i18n/format';
import { radius } from '../../theme/radius';

const NBSP = ' ';
const MINUS = '−';

// Freccia e testo di ogni esito (#148, #215). La freccia dice solo la direzione (su, giù, uguale): nessun colore per meglio o peggio.
// `delta`: il testo dice di quanto cambia rispetto all'ultima volta; `number`: dice il peso con il numero.
const LINE = {
  [SUGGESTION.UP]: { arrow: '↑', key: 'focus.suggested.line_delta', delta: true },
  [SUGGESTION.UP_STEP]: { arrow: '↑', key: 'focus.suggested.line_up_step' },
  [SUGGESTION.STAY]: { arrow: '=', key: 'focus.suggested.line_stay' },
  [SUGGESTION.STAY_NO_CRITERION]: { arrow: '=', key: 'focus.suggested.line_stay' },
  [SUGGESTION.BACK]: { arrow: '↑', key: 'focus.suggested.line_back', number: true },
  [SUGGESTION.DELOAD]: { arrow: '↓', key: 'focus.suggested.line_delta', delta: true },
  [SUGGESTION.DELOAD_STEP]: { arrow: '↓', key: 'focus.suggested.line_deload_step' },
};

// Il «·» fra le parti: muto per i lettori di schermo; spazi dentro un elemento che non va a capo, così il «·» resta attaccato alla parte
// prima e la riga si spezza solo dopo di lui
const Separator = () => <Box component="span" aria-hidden="true" sx={{ whiteSpace: 'nowrap' }}>{' · '}</Box>;

// Il peso suggerito (#235): una riga di testo sotto i campi di peso e ripetizioni. Prima forma: «↑ +2,5 kg rispetto all'ultima volta · Perché?».
// Se nel campo c'è un peso valido diverso dal suggerito (solo per gli esiti con un numero): «Suggerito 62,5 kg · Usa · Perché?».
// «Perché?» apre la spiegazione (`onExplain`), «Usa» scrive il suggerito nel campo (`onUse`, con i kg come stringa).
// Niente aria-live: la riga cambia a ogni tasto mentre si scrive il peso.
export default function SuggestedWeightLine({ suggestion, weightInput, weightUnit, onUse, onExplain }) {
  const { t } = useTranslation();
  const { colors } = useFocusColors();
  const whyRef = useRef(null);
  const locale = intlLocale();
  const shown = (kg) => formatWeightInUnit(kg, weightUnit, locale);
  const { arrow, key, delta, number } = LINE[suggestion.type];

  // Il confronto è nell'unità mostrata: il suggerito come lo vede l'utente contro il numero scritto nel campo
  const suggestedShown = suggestion.suggestedKg === null ? null : kgToDisplay(suggestion.suggestedKg, weightUnit);
  const typedValid = fieldToKg(weightInput, weightUnit, MAX_WEIGHT) !== null;
  const typed = !typedValid ? null : weightUnit === 'lb' ? parseDecimalText(weightInput) : parseFloat(weightInput);
  const changed = suggestedShown !== null && typed !== null && typed !== suggestedShown;

  const difference = () => {
    const diff = kgToDisplay(suggestion.suggestedKg, weightUnit) - kgToDisplay(suggestion.lastKg, weightUnit);
    return `${formatWeight(diff, locale, { signed: true, unit: false }).replace('-', MINUS)}${NBSP}${weightUnitLabel(weightUnit)}`;
  };

  const linkSx = {
    minHeight: 44, px: 0.5, verticalAlign: 'middle', font: 'inherit', fontWeight: 600, color: colors.text,
    textDecoration: 'underline', textUnderlineOffset: '3px', borderRadius: radius.sm,
  };
  const use = () => {
    onUse(String(suggestion.suggestedKg));
    // «Usa» sparisce: il fuoco resta nella riga, non cade sulla pagina
    whyRef.current?.focus();
  };

  return (
    <Box role="group" aria-label={t('focus.tools.suggested_weight.name')}
      sx={{ mt: -1.5, mb: 1, fontSize: '0.9375rem', color: colors.textSecondary, overflowWrap: 'anywhere' }}>
      {changed ? (
        <>
          {t('focus.suggested.line_changed', { weight: shown(suggestion.suggestedKg) })}
          <Separator />
          <ButtonBase onClick={use} aria-label={t('focus.suggested.use_aria', { weight: shown(suggestion.suggestedKg) })} sx={linkSx}>
            {t('focus.suggested.use')}
          </ButtonBase>
        </>
      ) : (
        <>
          <Box component="span" aria-hidden="true">{arrow}</Box>{' '}
          {t(key, delta ? { delta: difference() } : number ? { weight: shown(suggestion.suggestedKg) } : undefined)}
        </>
      )}
      <Separator />
      <ButtonBase ref={whyRef} onClick={onExplain} aria-haspopup="dialog" aria-label={t('focus.suggested.why_aria')} sx={linkSx}>
        {t('focus.suggested.why')}
      </ButtonBase>
    </Box>
  );
}
