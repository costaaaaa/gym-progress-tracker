import { Box, Chip, LinearProgress, Typography } from '@mui/material';
import LocalFireDepartmentIcon from '@mui/icons-material/LocalFireDepartment';
import { useTranslation } from 'react-i18next';
import { formatNumber, intlLocale } from '../../i18n/format';
import { formatTotalInUnit } from '../../utils/weightUnit';
import { TITLE_FONT_FAMILY } from '../../utils/fonts';
import { radius } from '../../theme/radius';

// Classifica del gruppo. Le righe arrivano già ordinate e con la posizione dal server
// (api/groups/read.php); qui cambia solo cosa si mostra per ogni scheda. Un campo null è un dato che chi guarda
// o quel membro non mostra: non si scrive nulla al suo posto.
const MEDALS = { 1: 'medal.gold', 2: 'medal.silver', 3: 'medal.bronze' };

const Metric = ({ row, board, weightUnit }) => {
  const { t } = useTranslation();
  if (board === 'streak') {
    if (row.streak_weeks == null) return null;
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <LocalFireDepartmentIcon sx={{ fontSize: 18, color: 'warning.text' }} />
        <Typography sx={{ fontWeight: 700 }}>
          {t('groups.board.streak_weeks', { count: row.streak_weeks })}
        </Typography>
      </Box>
    );
  }
  if (board === 'level') {
    if (row.level == null) return null;
    return (
      <Box sx={{ textAlign: 'right' }}>
        <Typography sx={{ fontWeight: 700 }}>{t('groups.board.level', { level: row.level })}</Typography>
        {row.total_xp != null && <Typography sx={{ fontSize: '1rem', color: 'text.secondary' }}>{formatNumber(row.total_xp)} XP</Typography>}
      </Box>
    );
  }
  return (
    <Box sx={{ minWidth: 150 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 1, mb: 0.5 }}>
        {row.workouts != null && <Typography sx={{ fontSize: '1rem', fontWeight: 700 }}>{row.workouts}/{row.goal}</Typography>}
        {row.volume_kg != null && <Typography sx={{ fontSize: '1rem', color: 'text.secondary' }}>{formatTotalInUnit(row.volume_kg, weightUnit, intlLocale())}</Typography>}
      </Box>
      {row.adherence != null && (
        <LinearProgress
          variant="determinate"
          value={Math.round(row.adherence * 100)}
          aria-label={t('groups.board.progress_label', { done: row.workouts, goal: row.goal })}
          sx={{ height: 8, borderRadius: 4 }}
        />
      )}
    </Box>
  );
};

const LeaderboardTable = ({ rows, board, weightUnit }) => {
  const { t } = useTranslation();
  // La barra della settimana è larga: sul telefono va sotto il nome, altrimenti il nome
  // resta di due lettere.
  const wide = board !== 'streak' && board !== 'level';
  if (!rows?.length) {
    return <Typography sx={{ color: 'text.secondary', py: 2 }}>{t('groups.board.empty')}</Typography>;
  }
  return (
    <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0 }}>
      {rows.map((row) => (
        <Box
          component="li"
          key={row.username}
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: wide ? { xs: 'wrap', sm: 'nowrap' } : 'nowrap',
            columnGap: 2,
            rowGap: 1,
            py: 1.5,
            px: 1.5,
            borderBottom: '1px solid',
            borderColor: 'divider',
            borderRadius: row.is_me ? radius.md : 0,
            bgcolor: row.is_me ? 'background.mine' : 'transparent',
          }}
        >
          <Typography
            sx={{
              width: 28,
              textAlign: 'center',
              fontFamily: TITLE_FONT_FAMILY,
              fontWeight: 800,
              fontSize: '1.125rem',
              color: MEDALS[row.rank] || 'text.secondary',
            }}
          >
            {row.rank}
          </Typography>
          <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
            <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
              {row.username}
            </Typography>
            {row.is_me && <Chip label={t('groups.board.me')} size="small" variant="outlined" sx={{ height: 24, fontSize: '0.875rem', color: 'text.primary', borderColor: 'text.secondary' }} />}
          </Box>
          <Box sx={wide ? { width: { xs: '100%', sm: 'auto' }, pl: { xs: '44px', sm: 0 } } : undefined}>
            <Metric row={row} board={board} weightUnit={weightUnit} />
          </Box>
        </Box>
      ))}
    </Box>
  );
};

export default LeaderboardTable;
