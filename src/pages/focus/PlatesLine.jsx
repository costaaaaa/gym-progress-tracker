import { useRef } from 'react';
import { Box, ButtonBase } from '@mui/material';
import { ChevronRight as ChevronIcon } from '@mui/icons-material';
import { Trans, useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useFocusColors } from './useFocusColors';
import { SUGGESTION_WORDS, suggestionDifference } from './suggestionWords';
import { PLATE_LIST_JOIN, platesFor, platesSentence, plateTokens, typedWeightShown } from './platesWords';
import { LINK_BUTTON } from '../../utils/buttonStyles';
import { formatWeight } from '../../utils/weightFormat';
import { DEFAULT_WEIGHT_UNIT, formatWeightInUnit, isWeightUnit, kgToDisplay } from '../../utils/weightUnit';
import { intlLocale } from '../../i18n/format';
import { radius } from '../../theme/radius';
import { useAfterKeyboard } from './useKeyboard';

const NBSP = ' ';

// Il «·» fra le parti: muto per i lettori di schermo; resta attaccato alla parte prima (spazio non separabile) e la riga si spezza
// solo dopo di lui
const Separator = () => <><Box component="span" aria-hidden="true">{`${NBSP}·`}</Box>{' '}</>;

// La riga unica dei dischi (#149), al posto di quella del peso suggerito quando il calcolatore c'è e nel campo c'è un peso:
// «Per lato 20 · 15 · 5 · ↑ +2,5 kg ›». Tutta la riga è un bottone che apre la finestra «Dischi» (`onOpen`). Dopo i dischi, la prima
// coda che vale: manca qualcosa («manca 1 kg»); un suggerimento con un numero e un peso scritto diverso («Usa 100 kg», un secondo
// bottone accanto al primo, che scrive il suggerito nel campo con `onUseSuggested`); il suggerimento, come la riga di #235 ma con la
// sola differenza; niente, senza suggerimento.
// Il bottone della riga non ha posizione: il suo ::before si stende sulla riga (position: relative) e «Usa» gli sta sopra. Un
// <button> è sempre un blocco in linea, quindi il testo va a capo dentro ciascuno dei due. Il contorno del fuoco da tastiera sta fuori
// dalla riga (1 px di distanza: la riga parte 4 px sotto i campi, e con 2 px l’anello arriverebbe al loro bordo), così non tocca il testo.
// `plan` e `planIndex`: il piano dei dischi dell'esercizio e la posizione di questa serie fra le allenanti (-1 in riscaldamento): se il peso
// scritto è quello previsto per la serie, i dischi sono quelli del piano (platesFor).
// Niente aria-live: la riga cambia a ogni tasto mentre si scrive il peso. Il nome del bottone è la frase della finestra
// («Per lato: 2 da 20 kg») più la coda quando è testo; i «·» e la freccia sono muti.
export default function PlatesLine({ suggestion, weightInput, weightUnit, barKey, plan, planIndex, onOpen, onUseSuggested }) {
  const { t, i18n } = useTranslation();
  const { colors } = useFocusColors();
  const { user } = useAuth();
  const rowRef = useRef(null);
  const afterKeyboard = useAfterKeyboard();
  const locale = intlLocale();

  const unit = isWeightUnit(weightUnit) ? weightUnit : DEFAULT_WEIGHT_UNIT;
  const number = (n) => formatWeight(n, i18n.language, { unit: false });
  const withUnit = (n) => `${number(n)}${NBSP}${unit}`;
  const weight = typedWeightShown(weightInput, unit);
  const { result } = platesFor(user?.plate_setup, unit, barKey, weight, { plan, planIndex });
  if (!result) return null;

  const sentence = platesSentence(t, result, number, unit);

  // La coda: `node` è quella scritta nella riga (dentro il bottone), `aria` quella a parole; `use` è il peso di «Usa» (un bottone a parte)
  let tail = null;
  let use = null;
  if (result.missing > 0) {
    const missing = t('focus.plates.missing', { weight: withUnit(result.missing) });
    tail = { node: <Box component="span" sx={{ color: colors.warningText, fontWeight: 600 }}>{missing}</Box>, aria: missing };
  } else if (suggestion) {
    const suggestedShown = suggestion.suggestedKg === null ? null : kgToDisplay(suggestion.suggestedKg, unit);
    if (suggestedShown !== null && suggestedShown !== weight) {
      use = formatWeightInUnit(suggestion.suggestedKg, unit, locale);
    } else {
      const { arrow, line, lineShows } = SUGGESTION_WORDS[suggestion.type];
      let text;
      let aria;
      if (lineShows === 'difference') {
        // Nella riga solo la differenza («↑ +2,5 kg»); a parole, la frase intera
        text = suggestionDifference(suggestion, unit);
        aria = t(line, { delta: text });
      } else {
        text = t(line, lineShows === 'weight' ? { weight: formatWeightInUnit(suggestion.suggestedKg, unit, locale) } : undefined);
        aria = text;
      }
      tail = { node: <><Box component="span" aria-hidden="true">{arrow}</Box>{' '}{text}</>, aria };
    }
  }

  const body = result.status === 'plates'
    ? <Trans i18nKey="focus.plates.line_per_side" values={{ list: plateTokens(result.plates, number).join(PLATE_LIST_JOIN) }}
      components={{ strong: <Box component="strong" sx={{ fontWeight: 700, color: colors.text }} /> }} />
    : <Box component="span" sx={{ fontWeight: 600, color: colors.text }}>{sentence}</Box>;

  // «Usa»: come i link di SuggestedWeightLine, con l'area di tocco di 44 x 44 e sopra lo pseudo-elemento della riga
  const useSx = [LINK_BUTTON, {
    font: 'inherit', fontWeight: 600, minWidth: 0, minHeight: 0, position: 'relative', zIndex: 1, verticalAlign: 'baseline', overflowWrap: 'normal',
    textAlign: 'left', borderRadius: radius.sm, textUnderlineOffset: '3px',
    '&.Mui-focusVisible': { outlineOffset: '1px' },
    '&::after': { content: '""', position: 'absolute', top: '50%', left: '50%', width: 'max(100%, 44px)', height: 'max(100%, 44px)', transform: 'translate(-50%, -50%)' },
  }];
  const rowSx = {
    display: 'inline-block', position: 'static', font: 'inherit', color: 'inherit', textAlign: 'left', overflowWrap: 'normal',
    borderRadius: radius.md, maxWidth: '100%',
    '&.Mui-focusVisible': { outline: 'none' },
    '&::before': { content: '""', position: 'absolute', inset: 0, borderRadius: radius.md },
    '&.Mui-focusVisible::before': { outline: `2px solid ${colors.text}`, outlineOffset: '1px' },
  };

  return (
    <Box data-testid="plates-line"
      sx={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 0.5, minHeight: 44, mt: -1.5, mb: 1, fontSize: '0.9375rem', color: colors.textSecondary }}>
      <Box sx={{ flex: 1, minWidth: 0, py: 0.5, overflowWrap: 'anywhere' }}>
        <ButtonBase ref={rowRef} onClick={(e) => { const row = e.currentTarget; afterKeyboard(() => { row.focus(); onOpen(); }); }} aria-haspopup="dialog"
          aria-label={tail ? t('focus.plates.line_aria', { sentence, tail: tail.aria }) : sentence} sx={rowSx}>
          {body}
          {tail && <><Separator />{tail.node}</>}
          {/* Il «·» prima di «Usa» sta in fondo al bottone della riga: se il testo dei dischi va a capo, «Usa» scende da solo e il «·» resta
              con i dischi, non in testa alla riga dopo */}
          {use && <Box component="span" aria-hidden="true">{`${NBSP}·`}</Box>}
        </ButtonBase>
        {use && (
          <>
            {' '}
            <ButtonBase onClick={() => { onUseSuggested(String(suggestion.suggestedKg)); rowRef.current?.focus(); }} sx={useSx}>
              {t('focus.plates.use', { weight: use })}
            </ButtonBase>
          </>
        )}
      </Box>
      <ChevronIcon aria-hidden="true" sx={{ flex: 'none', fontSize: 22, color: colors.textSecondary }} />
    </Box>
  );
}
