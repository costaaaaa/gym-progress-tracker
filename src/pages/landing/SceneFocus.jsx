import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '../../i18n/format';
import { TABULAR, TITLE_FONT_FAMILY } from '../../utils/fonts';
import { sceneSx, stageSx, useScrollScene } from './useScrollScene';
import { radius } from '../../theme/radius';
import { ILLUSTRATION_TEXT } from './illustration';

const TOTAL_SETS = 4;
const REST_SECONDS = 90;
const RING = { size: 208, stroke: 10 };
const STEPS = ['s1', 's2', 's3'];

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

// I passi (data-step) cambiano solo opacity: autoAlpha metterebbe visibility: hidden e li toglierebbe agli screen reader
// finché lo scorrimento non li mostra. Timeline: .2-.34 conferma della serie, .38-.46 cambio schermata, .46-.80 recupero che scorre, .80-.95 fine e vibrazione.
function build(tl, q) {
  const time = { v: REST_SECONDS };
  tl.to(q('[data-confirm]'), { scale: 0.95, duration: 0.03 }, 0.2)
    .to(q('[data-confirm]'), { scale: 1, duration: 0.03 }, 0.23)
    .fromTo(q('[data-dot-fill]'), { scale: 0 }, { scale: 1, duration: 0.05 }, 0.24)
    .fromTo(q('[data-new-set]'), { autoAlpha: 0, y: -8 }, { autoAlpha: 1, y: 0, duration: 0.05 }, 0.25)
    .to(q('[data-step="s1"]'), { opacity: 0, y: -16, duration: 0.05 }, 0.34)
    .fromTo(q('[data-step="s2"]'), { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.05 }, 0.38)
    .to(q('[data-screen="work"]'), { autoAlpha: 0, xPercent: -8, duration: 0.07 }, 0.38)
    .fromTo(q('[data-screen="rest"]'), { autoAlpha: 0, xPercent: 8 }, { autoAlpha: 1, xPercent: 0, duration: 0.07 }, 0.4)
    // autoRound: false, se no GSAP arrotonda i px all'intero e l'anello (pathLength 1) scatta da pieno a vuoto a metà.
    .fromTo(q('[data-ring]'), { strokeDashoffset: 0 }, { strokeDashoffset: 1, autoRound: false, duration: 0.34 }, 0.46)
    .to(time, {
      v: 0,
      duration: 0.34,
      onUpdate: () => {
        const el = q('[data-clock]')[0];
        if (el) el.textContent = clock(time.v);
      },
    }, 0.46)
    .to(q('[data-step="s2"]'), { opacity: 0, y: -16, duration: 0.05 }, 0.78)
    .fromTo(q('[data-step="s3"]'), { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.05 }, 0.82)
    .fromTo(q('[data-done]'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.04 }, 0.82)
    .to(q('[data-phone]'), { x: 5, duration: 0.012, repeat: 7, yoyo: true }, 0.82)
    .to(q('[data-phone]'), { x: 0, duration: 0.012 }, 0.92);
}

const Dot = ({ index, filled }) => (
  <Box
    sx={{
      width: 22,
      height: 22,
      borderRadius: '50%',
      border: '2px solid',
      borderColor: 'text.primary',
      bgcolor: filled ? 'text.primary' : 'transparent',
      position: 'relative',
      overflow: 'hidden',
    }}
  >
    {index === 3 && (
      <Box data-dot-fill sx={{ position: 'absolute', inset: 0, bgcolor: 'text.primary', borderRadius: '50%' }} />
    )}
  </Box>
);

const Value = ({ label, value }) => (
  <Box sx={{ flex: 1, textAlign: 'center', py: 1.5, borderRadius: radius.lg, bgcolor: 'action.hover' }}>
    <Typography sx={{ fontSize: '1em', color: 'text.secondary' }}>{label}</Typography>
    <Typography sx={{ ...TABULAR, fontWeight: 800, fontSize: '2em', lineHeight: 1.2 }}>{value}</Typography>
  </Box>
);

const Phone = ({ children, sx }) => (
  <Box
    aria-hidden="true"
    data-phone
    data-ui
    sx={{
      width: 320,
      maxWidth: '100%',
      border: '2px solid',
      borderColor: 'scene.text',
      borderRadius: '36px',
      bgcolor: 'background.paper',
      position: 'relative',
      overflow: 'hidden',
      flexShrink: 0,
      ...ILLUSTRATION_TEXT,
      // A 320 px di finestra la pagina lascia 288 px al telefono (largo 320) e il suo contenuto non ci sta più: con il testo ingrandito
      // (288 px sono 9 rem a 200%) il corpo del disegno segue la larghezza che ha, come un'immagine che si rimpicciolisce (14,4 px a 288 px) e mai più grande di 16 px.
      // A 100% il contenitore è largo almeno 18 rem: la soglia non scatta e il corpo resta 16 px.
      '@container (max-width: 17rem)': { fontSize: 'min(16px, calc(100cqw / 20))' },
      ...sx,
    }}
  >
    {children}
  </Box>
);

const WorkScreen = ({ t }) => (
  <Box data-screen="work" sx={{ position: 'absolute', inset: 0, p: 2.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
    <Box>
      <Typography sx={{ fontFamily: TITLE_FONT_FAMILY, fontWeight: 700, fontSize: '1.375em' }}>
        {t('home.landing.focus.exercise')}
      </Typography>
      <Typography sx={{ fontSize: '1em', color: 'text.secondary' }}>
        {t('home.landing.focus.set_of', { n: 3, total: TOTAL_SETS })}
      </Typography>
    </Box>
    <Box sx={{ display: 'flex', gap: 1.25 }}>
      {[1, 2, 3, 4].map((i) => (
        <Dot key={i} index={i} filled={i < 3} />
      ))}
    </Box>
    <Box sx={{ display: 'flex', gap: 1.25 }}>
      <Value label={t('home.landing.focus.weight')} value={`${formatNumber(72.5)} kg`} />
      <Value label={t('home.landing.focus.reps')} value="8" />
    </Box>
    {/* Parte elastica: su un telefono basso mostra meno righe, il bottone resta in fondo.
        Colonna che va a capo: le righe che non ci stanno intere passano in una colonna nascosta a destra. */}
    <Box sx={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', flexWrap: 'wrap', alignContent: 'flex-start', '& > *': { width: '100%' } }}>
      <Typography sx={{ fontSize: '1em', color: 'text.secondary', mb: 0.5 }}>{t('home.landing.focus.sets_done')}</Typography>
      {[1, 2, 3].map((n) => (
        <Box key={n} data-new-set={n === 3 ? '' : undefined} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.75 }}>
          <Typography sx={{ fontSize: '1em' }}>{t('focus.set_n', { n })}</Typography>
          <Typography sx={{ ...TABULAR, fontSize: '1em', fontWeight: 700 }}>{`${formatNumber(72.5)} kg × 8`}</Typography>
        </Box>
      ))}
    </Box>
    <Box
      data-confirm
      sx={{
        bgcolor: 'primary.main',
        color: 'common.white',
        borderRadius: radius.lg,
        py: 1.75,
        textAlign: 'center',
        fontWeight: 700,
        fontSize: '1.0625em',
      }}
    >
      {t('focus.confirm_set')}
    </Box>
  </Box>
);

const RestScreen = ({ t, live }) => {
  const r = (RING.size - RING.stroke) / 2;
  return (
    <Box
      data-screen="rest"
      sx={{ position: 'absolute', inset: 0, p: 2.5, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}
    >
      <Typography sx={{ fontWeight: 700, fontSize: '1em', alignSelf: 'flex-start' }}>
        {t('focus.rest')}
      </Typography>
      {/* Parte elastica: se il telefono è basso l'anello si rimpicciolisce, "Prossima" gli resta sotto
          e il bottone resta in fondo. --ring: lato dell'anello (48px = riga "Prossima" + spazi). */}
      <Box sx={{ flex: 1, minHeight: 0, alignSelf: 'stretch', containerType: 'size', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, pt: 1 }}>
        <Box
          sx={{
            '--ring': `min(${RING.size}px, 100cqw, 100cqh - 48px)`,
            '@supports not (width: 1cqh)': { '--ring': `${RING.size}px` },
            position: 'relative',
            width: 'var(--ring)',
            aspectRatio: '1',
            flexShrink: 0,
          }}
        >
          <svg width="100%" height="100%" viewBox={`0 0 ${RING.size} ${RING.size}`} style={{ transform: 'rotate(-90deg)', display: 'block' }}>
            <circle cx={RING.size / 2} cy={RING.size / 2} r={r} fill="none" strokeWidth={RING.stroke} stroke="currentColor" opacity="0.12" />
            <Box
              component="circle"
              data-ring
              cx={RING.size / 2}
              cy={RING.size / 2}
              r={r}
              fill="none"
              strokeWidth={RING.stroke}
              strokeLinecap="round"
              pathLength="1"
              strokeDasharray="1"
              strokeDashoffset={live ? 0 : 0.35}
              sx={{ stroke: (theme) => theme.palette.text.primary }}
            />
          </svg>
          <Typography
            data-clock
            sx={{ ...TABULAR, position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: `calc(var(--ring) * 44 / ${RING.size})` }}
          >
            {live ? clock(REST_SECONDS) : clock(58)}
          </Typography>
        </Box>
        <Typography sx={{ fontSize: '1em', color: 'text.secondary' }}>
          {t('focus.next_set', { n: 4, total: TOTAL_SETS })}
        </Typography>
      </Box>
      {live && (
        <Typography data-done sx={{ fontWeight: 700, fontSize: '1.0625em', mt: 'auto' }}>
          {t('home.landing.focus.done')}
        </Typography>
      )}
      <Box
        sx={{
          mt: live ? 0 : 'auto',
          alignSelf: 'stretch',
          border: '2px solid',
          borderColor: 'text.primary',
          borderRadius: radius.lg,
          py: 1.5,
          textAlign: 'center',
          fontWeight: 700,
          fontSize: '1.0625em',
        }}
      >
        {t('focus.skip_timer')}
      </Box>
    </Box>
  );
};

// Campo pieno da bordo a bordo: 100cqw è la larghezza della pagina (container-type sul Layout), senza scrollbar.
const FIELD = {
  isolation: 'isolate',
  bgcolor: 'scene.bg',
  '&::before': {
    content: '""',
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '50%',
    width: '100%',
    transform: 'translateX(-50%)',
    bgcolor: 'scene.bg',
    zIndex: -1,
    '@supports (width: 100cqw)': { width: '100cqw' },
  },
};

const Step = ({ id, t, live }) => (
  <Box data-step={id} sx={live ? { gridArea: '1 / 1' } : { mb: 3 }}>
    <Typography variant="h3" sx={{ fontSize: { xs: '1.375rem', md: '1.75rem' }, mb: 1 }}>
      {t(`home.landing.focus.${id}.title`)}
    </Typography>
    <Typography sx={{ fontSize: { xs: '1.0625rem', md: '1.1875rem' }, lineHeight: 1.5, maxWidth: 440, color: 'scene.muted' }}>
      {t(`home.landing.focus.${id}.text`)}
    </Typography>
  </Box>
);

const SceneFocus = () => {
  const { t } = useTranslation();
  const { ref, live, stageRef, textRef } = useScrollScene(build);

  return (
    <Box ref={ref} component="section" aria-labelledby="scene-focus-title" sx={{ ...sceneSx(live, 1.5, 1.5), ...FIELD }}>
      <Box ref={stageRef} sx={stageSx(live)}>
        <Box
          sx={{
            width: '100%',
            // Contenitore della query del telefono (larghezza data: 100% del palco)
            containerType: 'inline-size',
            display: 'grid',
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
            gap: { xs: 2.5, md: 8 },
            alignItems: 'center',
            // Telefono: il testo in alto, il telefono finto nello spazio che resta (al massimo 480px)
            ...(live && { height: { xs: '100%', md: 'auto' }, gridTemplateRows: { xs: 'auto minmax(0, 1fr)', md: 'none' }, py: { xs: 2, md: 0 } }),
          }}
        >
          <Box ref={textRef} sx={{ width: '100%', color: 'scene.text' }}>
            <Typography id="scene-focus-title" variant="h2" sx={{ fontSize: { xs: '1.75rem', md: '2.75rem' }, lineHeight: 1.1, mb: { xs: 2, md: 4 } }}>
              {t('home.landing.focus.title')}
            </Typography>
            <Box sx={live ? { display: 'grid' } : undefined}>
              {STEPS.map((id) => (
                <Step key={id} id={id} t={t} live={live} />
              ))}
            </Box>
          </Box>

          {live ? (
            <Phone sx={{ justifySelf: 'center', height: { xs: '100%', md: 560 }, maxHeight: { xs: 480, md: 'none' } }}>
              <WorkScreen t={t} />
              <RestScreen t={t} live />
            </Phone>
          ) : (
            <Box sx={{ display: 'flex', gap: 3, flexWrap: 'wrap', justifyContent: 'center' }}>
              <Phone sx={{ height: 500 }}>
                <WorkScreen t={t} />
              </Phone>
              <Phone sx={{ height: 500 }}>
                <RestScreen t={t} live={false} />
              </Phone>
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
};

export default SceneFocus;
