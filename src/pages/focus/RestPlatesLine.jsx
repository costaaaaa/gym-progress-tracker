import { Box, Typography } from '@mui/material';
import { Trans, useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useFocusColors } from './useFocusColors';
import { PLATE_LIST_JOIN, kgWeightShown, platesFor, platesSentence, plateTokens, restPlatesLineOn } from './platesWords';
import { plateChange } from '../../utils/plates';
import { formatWeight } from '../../utils/weightFormat';
import { DEFAULT_WEIGHT_UNIT, isWeightUnit } from '../../utils/weightUnit';

const NBSP = ' ';

// La riga dei dischi nel recupero (#149), sotto il peso della serie dopo: cosa cambiare sul bilanciere rispetto alla serie appena fatta
// («Togli 5 · resta 20 · 15 per lato»). Una riga di testo, non un controllo. Il confronto è fra i dischi per lato delle due serie,
// nell'unità mostrata e col bilanciere dell'esercizio; se la serie appena fatta non ha dischi (solo bilanciere, sotto il bilanciere,
// peso non calcolabile o nessuna serie) si scrivono i dischi della serie dopo. Se la riga c'è lo decide restPlatesLineOn, la stessa
// funzione che usa la pagina del recupero per il margine: senza riga (strumento spento, bilanciere non mostrato, peso della serie dopo
// vuoto o zero nell'unità mostrata) non disegna niente. `plates` è `{ barKey, shown, plan, planIndex, donePlanIndex }`: `plan` è il piano dei
// dischi dell'esercizio, `planIndex` la posizione della serie dopo fra le allenanti, `donePlanIndex` quella della serie appena fatta (-1 in riscaldamento:
// dischi più grandi); ognuna con il suo peso vero usa il carico del piano solo se quel peso è il previsto (platesFor).
export default function RestPlatesLine({ plates, nextWeightKg, justDoneWeightKg, weightUnit }) {
  const { t, i18n } = useTranslation();
  const { colors } = useFocusColors();
  const { user } = useAuth();

  if (!restPlatesLineOn(plates, nextWeightKg, weightUnit)) return null;
  const { barKey, plan, planIndex, donePlanIndex } = plates;

  const unit = isWeightUnit(weightUnit) ? weightUnit : DEFAULT_WEIGHT_UNIT;
  const number = (n) => formatWeight(n, i18n.language, { unit: false });
  const next = platesFor(user?.plate_setup, unit, barKey, kgWeightShown(nextWeightKg, unit), { plan, index: planIndex }).result;
  const before = platesFor(user?.plate_setup, unit, barKey, kgWeightShown(justDoneWeightKg, unit), { plan, index: donePlanIndex }).result;

  const list = (plates) => plateTokens(plates, number).join(PLATE_LIST_JOIN);
  const strong = { strong: <Box component="strong" sx={{ fontWeight: 700, color: colors.text }} /> };
  let body;
  if (next.status !== 'plates') {
    body = platesSentence(t, next, number, unit);
  } else if (before?.status !== 'plates') {
    body = <Trans i18nKey="focus.plates.line_per_side" values={{ list: list(next.plates) }} components={strong} />;
  } else {
    const { remove, add } = plateChange(before.plates, next.plates);
    const result = list(next.plates);
    if (!remove.length && !add.length) body = t('focus.plates.rest_same');
    else if (!add.length) body = <Trans i18nKey="focus.plates.rest_remove" values={{ remove: list(remove), result }} components={strong} />;
    else if (!remove.length) body = <Trans i18nKey="focus.plates.rest_add" values={{ add: list(add), result }} components={strong} />;
    else body = <Trans i18nKey="focus.plates.rest_both" values={{ remove: list(remove), add: list(add), result }} components={strong} />;
  }

  return (
    <Typography variant="body2" data-testid="rest-plates" sx={{ color: colors.textSecondary, textAlign: 'center', mb: 4, overflowWrap: 'break-word', maxWidth: '100%' }}>
      {body}
      {next.missing > 0 && (
        <>
          <Box component="span" aria-hidden="true">{`${NBSP}·`}</Box>{' '}
          <Box component="span" sx={{ color: colors.warningText, fontWeight: 600 }}>{t('focus.plates.missing', { weight: `${number(next.missing)}${NBSP}${unit}` })}</Box>
        </>
      )}
    </Typography>
  );
}
