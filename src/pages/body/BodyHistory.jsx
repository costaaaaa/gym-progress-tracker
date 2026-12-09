import { Card, TableContainer, useMediaQuery, useTheme } from '@mui/material';
import { useTranslation } from 'react-i18next';
import HistoryList from './HistoryList';
import HistoryTable from './HistoryTable';
import HistoryPagination from './HistoryPagination';

// Storico delle misurazioni: lista sotto `sm`, tabella da `sm`, paginazione. `history` è il risultato di paginate()
// La tabella, con il testo ingrandito, è più larga dello schermo: scorre in orizzontale dentro il suo riquadro (WCAG 1.4.10), che per
// questo ha un nome e si raggiunge da tastiera. La lista del telefono va a capo: nessun riquadro scorrevole.
const BodyHistory = ({ history, empty, onDelete, onPageChange, weightUnit }) => {
  const { t } = useTranslation();
  const isPhone = useMediaQuery(useTheme().breakpoints.down('sm'));
  const scrollRegion = isPhone ? {} : { role: 'region', tabIndex: 0, 'aria-label': t('body.history_region_aria') };
  return (
    <TableContainer component={Card} sx={{ p: 0 }} {...scrollRegion}>
      {isPhone ? (
        <HistoryList rows={history.rows} empty={empty} onDelete={onDelete} weightUnit={weightUnit} />
      ) : (
        <HistoryTable rows={history.rows} empty={empty} onDelete={onDelete} weightUnit={weightUnit} />
      )}
      {history.total > 0 && <HistoryPagination history={history} onPageChange={onPageChange} />}
    </TableContainer>
  );
};

export default BodyHistory;
