import { useContext } from 'react';
import { Box, Card, CardActionArea, Collapse, Skeleton, Typography, useMediaQuery } from '@mui/material';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { Link as RouterLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { TITLE_FONT_FAMILY, TABULAR } from '../../../utils/fonts';
import { BlockEditContext } from './blockEdit';

const COLLAPSE_MS = 250;

// Guscio comune dei blocchi dei moduli. Piccola (di partenza) = una riga tutta cliccabile verso la pagina del modulo:
// titolo, una riga con un dato, a destra l'eventuale segno e la freccia. Grande = la stessa riga in testa e sotto il
// contenuto pieno (`children`); il passaggio è un Collapse, spento da «riduci movimento». Un blocco il cui contenuto
// pieno ripete il dato (`contentRepeatsSummary`) quando è grande non disegna in testa né il dato né il segno: resta il titolo.
// In «Modifica Home» (`BlockEditContext`) la riga non è un link, non ha la freccia e sotto ci sono i comandi del blocco.
// `status`: 'loading' (titolo e segnaposto) | 'error' (titolo e link restano, la riga dice che i dati non ci sono) | 'ok'.
const BlockShell = ({ title, to, status, summary, sign = null, large = false, contentRepeatsSummary = false, children = null }) => {
  const { t } = useTranslation();
  const controls = useContext(BlockEditContext);
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const headOnlyTitle = large && contentRepeatsSummary;
  const line = (() => {
    if (status === 'loading') return <Skeleton data-testid="block-skeleton" variant="text" width="60%" sx={{ fontSize: '0.875rem' }} />;
    if (status === 'error') return <Typography sx={{ fontSize: '0.875rem', color: 'text.secondary' }}>{t('home.block.unavailable')}</Typography>;
    if (headOnlyTitle) return null;
    return <Typography sx={{ fontSize: '0.875rem', color: 'text.secondary', overflowWrap: 'anywhere', ...TABULAR }}>{summary}</Typography>;
  })();
  const head = (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="h2" sx={{ fontFamily: TITLE_FONT_FAMILY, fontWeight: 600, fontSize: '1rem' }}>{title}</Typography>
        {line}
      </Box>
      {status === 'ok' && !headOnlyTitle && sign}
      {!controls && <ChevronRightIcon aria-hidden sx={{ color: 'text.secondary', flexShrink: 0 }} />}
    </Box>
  );
  return (
    <Card data-testid="home-block" aria-busy={status === 'loading' ? 'true' : undefined}>
      {controls ? (
        <Box sx={{ minHeight: 44, px: 2.5, py: 1.75 }}>{head}</Box>
      ) : (
        <CardActionArea component={RouterLink} to={to} sx={{ minHeight: 44, px: 2.5, py: 1.75 }}>{head}</CardActionArea>
      )}
      <Collapse in={large && status === 'ok'} appear={false} timeout={reduceMotion ? 0 : COLLAPSE_MS} unmountOnExit>
        <Box sx={{ px: 2.5, pb: 2.5, pt: 0.5 }}>{children}</Box>
      </Collapse>
      {controls}
    </Card>
  );
};

export default BlockShell;
