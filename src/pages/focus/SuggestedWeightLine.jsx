import { useRef } from 'react';
import { Box, ButtonBase } from '@mui/material';
import { Trans, useTranslation } from 'react-i18next';
import { useFocusColors } from './useFocusColors';
import { SUGGESTION_WORDS } from './suggestionWords';
import { LINK_BUTTON } from '../../utils/buttonStyles';
import { formatWeight } from '../../utils/weightFormat';
import { MAX_WEIGHT, fieldToKg, formatWeightInUnit, kgToDisplay, roundCents, weightUnitLabel } from '../../utils/weightUnit';
import { intlLocale } from '../../i18n/format';
import { radius } from '../../theme/radius';

const NBSP = '\u00a0';
const MINUS = '\u2212';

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
  const { arrow, line, lineShows } = SUGGESTION_WORDS[suggestion.type];

  // Il confronto è nell'unità mostrata, sul peso come si salva: kg a 0,01 (62,504 è 62,5), poi mostrato come lo vede l'utente (in lb il
  // quarto di libbra). Un solo passaggio dal campo ai kg; vuoto o non valido (`null`) vale prima forma.
  const suggestedShown = suggestion.suggestedKg === null ? null : kgToDisplay(suggestion.suggestedKg, weightUnit);
  const typedKg = fieldToKg(weightInput, weightUnit, MAX_WEIGHT);
  const typedShown = typedKg === null ? null : kgToDisplay(roundCents(typedKg), weightUnit);
  const changed = suggestedShown !== null && typedShown !== null && typedShown !== suggestedShown;

  const difference = () => {
    const diff = kgToDisplay(suggestion.suggestedKg, weightUnit) - kgToDisplay(suggestion.lastKg, weightUnit);
    return `${formatWeight(diff, locale, { signed: true, unit: false }).replace('-', MINUS)}${NBSP}${weightUnitLabel(weightUnit)}`;
  };

  // Come gli altri comandi in forma di link (LINK_BUTTON), nel corpo della riga: carattere e interlinea della riga (un <button> nativo non
  // li eredita), la parola intera. Il bottone è largo quanto la sua parola, senza padding: gli spazi a vista attorno ai «·» sono quelli dei
  // separatori, uguali per ogni parte. L'area di tocco di 44 x 44 è l'altezza minima del bottone e un ::after centrato largo almeno 44 px.
  const linkSx = [LINK_BUTTON, {
    font: 'inherit', fontWeight: 600, minWidth: 0, position: 'relative', verticalAlign: 'baseline', overflowWrap: 'normal',
    borderRadius: radius.sm, textUnderlineOffset: '3px',
    '&.Mui-focusVisible': { outlineOffset: '1px' },
    '&::after': { content: '""', position: 'absolute', top: 0, bottom: 0, left: '50%', width: 'max(100%, 44px)', transform: 'translateX(-50%)' },
  }];
  const use = () => {
    onUse(String(suggestion.suggestedKg));
    // «Usa» sparisce: il fuoco resta nella riga, non cade sulla pagina
    whyRef.current?.focus();
  };

  return (
    <Box role="group" aria-label={t('focus.tools.suggested_weight.name')}
      sx={{ mt: -1.5, mb: 1, fontSize: '0.9375rem', color: colors.textSecondary, overflowWrap: 'anywhere', textWrap: 'balance' }}>
      {changed ? (
        <>
          <Trans i18nKey="focus.suggested.line_changed" values={{ weight: shown(suggestion.suggestedKg) }}
            components={{ strong: <Box component="strong" sx={{ fontWeight: 700, color: colors.text }} /> }} />
          <Separator />
          <ButtonBase onClick={use} aria-label={t('focus.suggested.use_aria', { weight: shown(suggestion.suggestedKg) })} sx={linkSx}>
            {t('focus.suggested.use')}
          </ButtonBase>
        </>
      ) : (
        <>
          <Box component="span" aria-hidden="true">{arrow}</Box>{' '}
          {t(line, lineShows === 'difference' ? { delta: difference() } : lineShows === 'weight' ? { weight: shown(suggestion.suggestedKg) } : undefined)}
        </>
      )}
      <Separator />
      <ButtonBase ref={whyRef} onClick={onExplain} aria-haspopup="dialog" aria-label={t('focus.suggested.why_aria')} sx={linkSx}>
        {t('focus.suggested.why')}
      </ButtonBase>
    </Box>
  );
}
