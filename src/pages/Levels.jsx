import { useState, useEffect, useCallback } from 'react';
import { Box, Card, CircularProgress, Grid, LinearProgress, Typography } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import CheckIcon from '@mui/icons-material/Check';
import { useTranslation } from 'react-i18next';
import { API_BASE_URL } from '../config';
import { xpIntoLevel, xpForNextLevel } from '../utils/gamificationLevels';
import { formatDate, formatNumber, intlLocale } from '../i18n/format';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import RequireLogin from '../components/Groups/RequireLogin';
import ModuleGate from '../components/ModuleGate';
import { formatTotalInUnit, kgToTotal, usesTonnes, weightUnitLabel } from '../utils/weightUnit';
import { achievementLabel } from '../i18n/labels';
import { TITLE_FONT_FAMILY } from '../utils/fonts';
import { ELLIPSIS_IN_WIDE_BOX } from '../theme/narrowScreens';
import { radius } from '../theme/radius';
import BackArrow from '../components/BackArrow';
import LoadError from '../components/LoadError';
import { requestErrorText } from '../utils/requestError';

const STATS_NARROW = '@container (max-width: 15rem)';

// Solo queste tre categorie hanno una griglia dedicata: "strength" è esclusa perché il suo
// ruolo è coperto dalla sezione "Livelli per esercizio" (il catalogo backend resta invariato).
const CATEGORY_ORDER = ['sessions', 'tonnage', 'streak'];

const BORDERED = { boxShadow: 'none', border: '1px solid', borderColor: 'divider' };
const solidBar = (height) => ({
  height,
  borderRadius: `${height / 2}px`,
  bgcolor: 'divider',
  '& .MuiLinearProgress-bar': { borderRadius: `${height / 2}px`, bgcolor: 'primary.main' },
});

function exProgressPct(xp) {
  const xpNum = parseInt(xp, 10);
  const span = xpForNextLevel(xpNum);
  return span > 0 ? Math.round((xpIntoLevel(xpNum) / span) * 100) : 100;
}

// Valore attuale e soglia di una tappa, come testo ("58 di 100", "184 t di 420 t")
const progressOf = (t, cat, data, achievement, unit) => {
  const tonnes = (kg) => (usesTonnes(unit)
    ? t('profile.achievements.tonnes', { value: formatNumber(kg / 1000, { maximumFractionDigits: 1 }) })
    : formatTotalInUnit(kg, unit, intlLocale()));
  const current = { sessions: data.total_sessions, tonnage: data.lifetime_volume_kg, streak: data.longest_streak }[cat];
  const text = cat === 'tonnage'
    ? [tonnes(current), tonnes(achievement.threshold)]
    : [formatNumber(current), formatNumber(achievement.threshold)];
  return { pct: Math.min(100, (current / achievement.threshold) * 100), label: t('profile.achievements.progress', { current: text[0], target: text[1] }) };
};

const AchievementCard = ({ achievement, isNext, progress, weightUnit }) => {
  const { t } = useTranslation();
  const { locked, unlocked_at } = achievement;
  const label = achievementLabel(achievement.key, achievement.label, weightUnit);
  return (
    <Card sx={{
      ...BORDERED, borderRadius: radius.lg, p: '16px 12px', textAlign: 'center', height: '100%',
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      ...(isNext && { borderColor: 'text.primary' }),
    }}>
      {!locked && <CheckIcon sx={{ fontSize: 22, color: 'success.main', mb: 0.75 }} />}
      {locked && !isNext && <LockOutlinedIcon sx={{ fontSize: 22, color: 'text.disabled', mb: 0.75 }} />}
      {isNext && <Typography sx={{ fontSize: '1rem', color: 'text.secondary', mb: 0.5 }}>{t('profile.achievements.next')}</Typography>}
      <Typography sx={{ fontSize: '1rem', fontWeight: 600, lineHeight: 1.3, color: locked && !isNext ? 'text.secondary' : 'text.primary' }}>{label}</Typography>
      {!locked && unlocked_at && (
        <Typography sx={{ fontSize: '1rem', color: 'text.secondary', mt: 0.5 }}>
          {formatDate(unlocked_at, { day: 'numeric', month: 'short', year: 'numeric' })}
        </Typography>
      )}
      {isNext && (
        <Box sx={{ width: '100%', mt: 'auto', pt: 1 }}>
          <LinearProgress variant="determinate" value={progress.pct} aria-label={t('profile.achievement_progress_aria', { label })} sx={{ ...solidBar(6), mb: 0.75 }} />
          <Typography sx={{ fontSize: '1rem', color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{progress.label}</Typography>
        </Box>
      )}
    </Card>
  );
};

const LevelsBody = () => {
  const { t } = useTranslation();
  const { weightUnit } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  // L'errore della lettura: il testo si sceglie al render, nella lingua di quel momento
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    fetch(`${API_BASE_URL}api/gamification/profile.php`, { credentials: 'include' })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok || !body?.success) throw new Error(body?.message);
        setData(body);
      })
      .catch((e) => {
        console.error('Errore nel caricamento del profilo:', e);
        setError(e);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', pt: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!data) {
    return <LoadError message={requestErrorText(error, t, t('profile.unavailable'))} onRetry={load} />;
  }

  const {
    level, total_xp, xp_into_level, xp_for_next_level,
    lifetime_volume_kg, total_sessions, longest_streak,
    exercises, achievements,
  } = data;

  const progress = xp_for_next_level > 0
    ? Math.round((xp_into_level / xp_for_next_level) * 100)
    : 100;

  const byCategory = {};
  achievements.forEach(a => {
    if (!byCategory[a.category]) byCategory[a.category] = [];
    byCategory[a.category].push(a);
  });

  const statTiles = [
    { value: formatNumber(total_sessions), label: t('profile.stat.sessions') },
    { value: formatNumber(Math.round(kgToTotal(lifetime_volume_kg, weightUnit))), label: t('profile.stat.volume', { unit: weightUnitLabel(weightUnit) }) },
    { value: formatNumber(longest_streak), label: t('profile.stat.streak') },
  ];

  return (
    <Box sx={{ pb: 4 }}>
      {/* Card livello */}
      <Card sx={{ ...BORDERED, p: { xs: 2.5, sm: '26px' }, mb: 3, containerType: 'inline-size' }}>
        <Box sx={{ mb: 2.5 }}>
          <Typography sx={{ fontFamily: TITLE_FONT_FAMILY, fontWeight: 800, fontSize: '1.625rem', lineHeight: 1 }}>
            {t('profile.level', { level })}
          </Typography>
          <Typography sx={{ fontSize: '1rem', color: 'text.secondary', mt: 0.5 }}>
            {t('level.total_xp', { xp: formatNumber(total_xp) })}
          </Typography>
        </Box>

        <Box sx={{ mb: 2.5 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.75 }}>
            <Typography sx={{ fontSize: '1rem', color: 'text.secondary' }}>{t('profile.xp_current', { xp: formatNumber(xp_into_level) })}</Typography>
            <Typography sx={{ fontSize: '1rem', color: 'text.secondary' }}>
              {t('profile.xp_to_next', { xp: formatNumber(xp_for_next_level), level: level + 1 })}
            </Typography>
          </Box>
          <LinearProgress variant="determinate" value={progress} aria-label={t('level.progress_aria', { level: level + 1 })} sx={solidBar(9)} />
        </Box>

        {/* Tre colonne come prima; con la card stretta (testo grande) le statistiche vanno a capo come righe */}
        <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${statTiles.length}, auto)`, justifyContent: 'start', columnGap: { xs: 2, sm: 3, md: 5 }, [STATS_NARROW]: { display: 'flex', flexWrap: 'wrap', rowGap: 2 } }}>
          {statTiles.map((stat) => (
            <Box key={stat.label} sx={{ minWidth: 0 }}>
              <Typography variant="statNumber" sx={{ overflowWrap: 'normal', [STATS_NARROW]: { overflowWrap: 'anywhere' } }}>{stat.value}</Typography>
              <Typography sx={{ fontSize: '1rem', color: 'text.secondary', mt: 0.5, overflowWrap: 'anywhere' }}>{stat.label}</Typography>
            </Box>
          ))}
        </Box>
      </Card>

      {/* Livelli per esercizio — precede i traguardi */}
      {exercises.length > 0 && (
        <Box sx={{ mb: 3 }}>
          <Typography variant="cardTitle" sx={{ mb: 2 }}>
            {t('profile.exercises_title')}
          </Typography>
          <Grid container spacing={2}>
            {exercises.map(ex => (
              <Grid item xs={12} sm={6} key={ex.exercise_id}>
                <Card sx={{ ...BORDERED, borderRadius: radius.xl, p: '18px', containerType: 'inline-size' }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.25 }}>
                    <Typography sx={{ fontSize: '1rem', fontWeight: 600, minWidth: 0, ...ELLIPSIS_IN_WIDE_BOX }}>
                      {ex.name}
                    </Typography>
                    <Box data-level-chip sx={{
                      bgcolor: 'action.selected',
                      color: 'text.primary',
                      fontSize: '0.8125rem',
                      fontWeight: 700,
                      borderRadius: radius.pill,
                      px: 1.25,
                      py: 0.25,
                      ml: 1,
                      flexShrink: 0,
                    }}>
                      {t('profile.exercise_level', { level: ex.level })}
                    </Box>
                  </Box>
                  <LinearProgress variant="determinate" value={exProgressPct(ex.xp)} aria-label={t('profile.exercise_xp_aria', { name: ex.name })} sx={{ ...solidBar(6), mb: 0.75 }} />
                  <Typography sx={{ fontSize: '1rem', color: 'text.secondary' }}>{t('profile.xp_current', { xp: formatNumber(ex.xp) })}</Typography>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Box>
      )}

      {/* Traguardi — solo sessions / tonnage / streak, "strength" esclusa dal rendering */}
      <Typography variant="cardTitle" sx={{ mb: 2 }}>
        {t('profile.achievements.title')}
      </Typography>
      {CATEGORY_ORDER.filter(cat => byCategory[cat]?.length).map(cat => {
        const items = byCategory[cat];
        const next = items.find((a) => a.locked);
        return (
          <Box key={cat} sx={{ mb: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mb: 1.25 }}>
              <Typography variant="cardTitle" sx={{ fontSize: '1rem' }}>{t(`profile.achievements.category.${cat}`)}</Typography>
              <Typography sx={{ fontSize: '1rem', color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                {t('profile.achievements.count', { earned: items.filter((a) => !a.locked).length, total: items.length })}
              </Typography>
            </Box>
            <Grid container spacing={1.5}>
              {items.map(a => (
                <Grid item xs={6} sm={3} key={a.key}>
                  <AchievementCard achievement={a} isNext={a === next} weightUnit={weightUnit} progress={a === next ? progressOf(t, cat, data, a, weightUnit) : null} />
                </Grid>
              ))}
            </Grid>
          </Box>
        );
      })}
    </Box>
  );
};

const LevelsContent = () => {
  const { t } = useTranslation();
  return (
    <Box sx={{ width: '100%' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3 }}>
        <BackArrow to="/" label={t('nav.home')} />
        <Typography variant="pageTitle" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{t('modules.levels.name')}</Typography>
      </Box>
      <LevelsBody />
    </Box>
  );
};

const Levels = () => {
  const { t } = useTranslation();
  usePageMeta(t('modules.levels.name'), t('levels.meta.description'));
  return <RequireLogin><ModuleGate module="levels"><LevelsContent /></ModuleGate></RequireLogin>;
};

export default Levels;
