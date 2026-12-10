import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { alpha } from '@mui/material/styles';
import { AppBar, Toolbar, Typography, Button, ButtonGroup, Box, Avatar, useMediaQuery, IconButton, useTheme, Tooltip, CircularProgress, Menu, MenuItem, ListItemIcon, ListItemText } from '@mui/material';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import LightModeIcon from '@mui/icons-material/LightMode';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import { useAuth } from '../../context/AuthContext';
import { useThemeMode } from '../../context/ThemeModeContext';
import { safeNext } from '../../utils/safeNext';
import { useTranslation } from 'react-i18next';
import { visuallyHidden } from '@mui/utils';
import { BELOW_360 } from '../../theme/narrowScreens';
import { isAuthPath, stripLangPrefix, useLocalizedPath } from '../../i18n/paths';
import { TITLE_FONT_FAMILY } from '../../utils/fonts';
import LogoMark from '../LogoMark';
import { useCenterActions, centerActionProps } from '../../hooks/useCenterActions';

// Voci del centro nav desktop: Home / Schede / Storico / Progressi; a destra il pulsante diviso
// «Inizia allenamento ▾», il tema e l'avatar. Su mobile la navigazione vive in BottomNav.jsx
// (Home/Schede/pulsante centrale/Storico/Progressi); qui restano solo il nome, il toggle tema e l'avatar —
// "Profilo" non ha un link testuale, l'avatar è l'unico ingresso, sia su desktop che su mobile.
// Bottoni di accesso: sui telefoni meno spazio ai lati, da sm il padding del tema (18px)
const SIGN_IN_PX = { xs: 1, sm: '18px' };

// Barra desktop con il testo molto ingrandito (da 900 px, es. 200% e finestra sotto i 960 px): né la scritta «LiftIndex» né le voci
// entrano nelle colonne `1fr auto 1fr` e si sovrapponevano. Sotto questa larghezza della barra, in rem (la barra, AppBar, a md è larga
// almeno 56 rem a 100%, quindi non scatta mai a 100% né fino al 175%), la scritta resta solo per gli screen reader e le colonne
// sono «auto, il resto, auto».
// (la query a md sta in un elemento a parte dell'array `sx`, con `theme.breakpoints.up('md')`: nello stesso oggetto dei valori per
// breakpoint di MUI avrebbe la stessa chiave e li sostituirebbe)
const NARROW_BAR = '@container (max-width: 30.5rem)';

// Il pulsante «Inizia allenamento»: stesso aspetto nel pulsante vero e nel righello che ne misura la larghezza intera
// (nowrap: con un carattere di riserva più stretto del previsto la scritta può non stare nel margine, e senza nowrap andrebbe a capo)
const MAIN_BUTTON_SX = { fontSize: '0.875rem', whiteSpace: 'nowrap' };
// Solo icona (▶ più la freccia del menu): largo come la freccia, l'icona al centro
const ICON_ONLY_SX = { minWidth: 40, px: 0.5, '& .MuiButton-startIcon': { m: 0 } };

// Margine sulla scritta finché il carattere della scritta (Inter) non è pronto e il caricamento è in corso: il carattere di riserva è
// più stretto di Inter (circa il 5%); 1,06 è il più piccolo che, misurato a passi di 1 px con caricamenti a freddo, toglie lo
// spostamento di altezza (64→69 px) in italiano e in inglese
const FALLBACK_FONT_MARGIN = 1.06;

// Il pulsante principale del gruppo. Con la scritta troppo larga per la colonna è solo icona: il nome resta per gli screen reader
// e nel tooltip (che non serve, né compare, quando la scritta si legge)
const MainActionButton = ({ iconOnly, action }) => {
  const button = (
    <Button
      component={RouterLink}
      to={action.to}
      startIcon={<action.Icon />}
      sx={{ ...MAIN_BUTTON_SX, ...(iconOnly && ICON_ONLY_SX) }}
    >
      <Box component="span" sx={iconOnly ? visuallyHidden : undefined}>{action.label}</Box>
    </Button>
  );
  return iconOnly ? <Tooltip title={action.label}>{button}</Tooltip> : button;
};

const navItems = [
  { label: 'nav.home', path: '/' },
  { label: 'nav.plans', path: '/schede' },
  { label: 'nav.history', path: '/storico' },
  { label: 'nav.progress', path: '/progressi' },
];


// `redBar`: l'apertura della Home è rossa (lo dice il Layout). La barra segue solo sul telefono dentro l'app
const Navbar = ({ redBar = false }) => {
  const location = useLocation();
  const { t } = useTranslation();
  const localizedPath = useLocalizedPath();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  // Da md, con la barra stretta (query a contenitore in rem; vedi NARROW_BAR)
  const onNarrowBar = (styles) => ({ [theme.breakpoints.up('md')]: { [NARROW_BAR]: styles } });
  const { mode, toggleThemeMode } = useThemeMode();
  const actions = useCenterActions();
  const mainAction = actions.find((action) => action.main);
  const [moreAnchor, setMoreAnchor] = useState(null);

  // L'altezza della riga dei controlli (sale se vanno a capo) la legge la scena della landing per stare sotto la barra
  const toolbarRef = useRef(null);
  useEffect(() => {
    const root = document.documentElement;
    // Una notifica già in coda può arrivare a barra smontata: il riferimento è vuoto e non c'è più niente da pubblicare
    const publish = () => {
      if (toolbarRef.current) root.style.setProperty('--navbar-height', `${toolbarRef.current.getBoundingClientRect().height}px`);
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(toolbarRef.current);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--navbar-height');
    };
  }, []);

  // Utilizziamo il context invece della logica locale
  const { isLoggedIn, user, loading, emailState } = useAuth();
  // Con l'app bloccata dalla conferma dell'email le voci porterebbero a pagine che rispondono 403
  const showAppNav = isLoggedIn && emailState?.blocked !== true;

  // Accedi e Registrati conservano la pagina a cui tornare: il ?next= già presente
  // su login e registrazione, oppure il link di invito che si sta guardando.
  const barePath = stripLangPrefix(location.pathname);
  const onAuthPage = isAuthPath(location.pathname);
  // Pagine di accesso: il bottone rosso è quello del modulo, la Navbar resta in testo
  const onAccessPage = onAuthPage || barePath === '/forgot-password' || barePath === '/reset-password';
  const authNext = onAuthPage
    ? safeNext(location.search)
    : location.pathname.startsWith('/entra') ? location.pathname + location.search : '/';
  const withNext = (path) => (authNext === '/' ? localizedPath(path) : `${localizedPath(path)}?next=${encodeURIComponent(authNext)}`);

  // Stato locale per tracciare se l'autenticazione è stata verificata
  const [authVerified, setAuthVerified] = useState(false);

  // Aggiorniamo lo stato locale quando cambia lo stato di loading
  useEffect(() => {
    if (!loading) {
      setAuthVerified(true);
    }
  }, [loading]);

  // Il pulsante «Inizia allenamento» ha la scritta solo se sta, su una riga, nella colonna destra: se non sta resta l'icona. Si misura la
  // scritta vera (il righello nascosto è il gruppo di pulsanti con la scritta intera) contro lo spazio della colonna destra, che è
  // metà di quel che le voci al centro lasciano alla barra: segue lingua, allenamento a metà e dimensione del testo, senza soglie.
  const [iconOnly, setIconOnly] = useState(false);
  const rightRef = useRef(null);
  const rulerRef = useRef(null);
  const groupRef = useRef(null);
  const logoRef = useRef(null);
  const centerRef = useRef(null);
  const hasMainButton = !isMobile && authVerified && showAppNav;
  useLayoutEffect(() => {
    const right = rightRef.current;
    const ruler = rulerRef.current;
    const group = groupRef.current;
    const toolbar = toolbarRef.current;
    const logo = logoRef.current;
    const center = centerRef.current;
    if (!hasMainButton || !right || !ruler || !group || !toolbar || !logo || !center) return undefined;
    const fonts = document.fonts;
    const measure = () => {
      const kids = [...right.children].filter((el) => el !== ruler);
      if (kids.length === 0) return;
      const rightEdge = right.getBoundingClientRect().right;
      const available = (rightEdge - logo.getBoundingClientRect().left - center.getBoundingClientRect().width) / 2;
      const rest = kids[kids.length - 1].getBoundingClientRect().right - kids[0].getBoundingClientRect().left - group.getBoundingClientRect().width;
      const loading = fonts ? fonts.status === 'loading' && !fonts.check(getComputedStyle(ruler.firstElementChild).font) : false;
      // Finché il carattere della scritta non è arrivato le larghezze sono quelle del carattere di riserva, più strette di Inter: la scritta
      // che oggi sta potrebbe non starci a caricamento finito, e la barra si dipingerebbe a 69 px (scritta a capo) prima di correggersi. In
      // quel momento la scritta deve starci con un margine. Il margine c'è solo se il caricamento è in corso (`status` 'loading') e il
      // carattere della scritta non è ancora pronto (`fonts.check` sul suo font: `status` da solo aspetta anche gli altri, come Lexend).
      // Se Inter non si carica `check` resta false per sempre, ma a `loadingerror` lo `status` torna 'loaded' e la misura è esatta. Si
      // rimisura a `loadingdone` e `loadingerror`. Il margine vale per un
      // carattere di riserva stretto come quello provato: con uno più stretto la scritta (nowrap) può non starci per un fotogramma, ma
      // non va a capo. I rettangoli si leggono prima: è la loro lettura a far partire il layout, e con lui il caricamento dei caratteri.
      // (jsdom non ha `document.fonts`)
      const rulerWidth = ruler.getBoundingClientRect().width * (loading ? FALLBACK_FONT_MARGIN : 1);
      // 0,1 px di tolleranza: il browser misura al sessantaquattresimo di pixel, e la scritta che sta di giusto resta
      setIconOnly(rest + rulerWidth > available + 0.1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(toolbar);
    // il centro (le voci): il grassetto della voce attiva ne cambia la larghezza senza che la barra cambi
    observer.observe(center);
    observer.observe(ruler);
    fonts?.addEventListener('loadingdone', measure);
    fonts?.addEventListener('loadingerror', measure);
    return () => {
      observer.disconnect();
      fonts?.removeEventListener('loadingdone', measure);
      fonts?.removeEventListener('loadingerror', measure);
    };
  }, [hasMainButton, mainAction?.label]);

  const isActive = (path) => {
    return path === '/' ? location.pathname === '/' : location.pathname === path || location.pathname.startsWith(`${path}/`);
  };

  const phoneApp = isMobile && showAppNav;
  const onRed = phoneApp && redBar;
  const onAccountPage = location.pathname === '/account' || location.pathname.startsWith('/account/');
  const initials = user?.username ? user.username.charAt(0).toUpperCase() : '?';

  return (
    <AppBar
      position="sticky"
      elevation={0}
      sx={{
        overflowX: 'hidden',
        containerType: 'inline-size',
        ...(onRed && {
          background: theme.palette.primary.main,
          color: theme.palette.common.white,
          borderBottom: 'none',
          // Sul rosso il contorno scuro del tema dà 3,2 : 1: qui è bianco (5,5 : 1)
          // (il logo è un link: lo copre la regola globale a:focus-visible del tema, qui battuta per specificità)
          '& .Mui-focusVisible, & a:focus-visible': { outline: `2px solid ${theme.palette.common.white}` },
        }),
      }}
    >
      <Toolbar
        ref={toolbarRef}
        sx={[
          {
            // Telefoni: riga che va a capo se i controlli non stanno accanto al marchio (spaziatura del testo)
            display: { xs: 'flex', sm: 'grid' },
            flexWrap: 'wrap',
            rowGap: 0.5,
            gridTemplateColumns: { sm: 'minmax(0, 1fr) auto', md: 'minmax(0, 1fr) auto minmax(0, 1fr)' },
            alignItems: 'center',
            minHeight: '64px !important',
            maxWidth: '1180px',
            mx: 'auto',
            width: '100%',
            px: { xs: 2, md: '32px' },
          },
          onNarrowBar({ gridTemplateColumns: 'auto minmax(0, 1fr) auto' }),
        ]}
      >
        {/* Sinistra: logo */}
        <Box
          ref={logoRef}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.2,
            justifySelf: 'start',
            cursor: 'pointer',
            textDecoration: 'none',
            color: onRed ? 'inherit' : 'text.primary',
          }}
          component={RouterLink}
          to={localizedPath('/')}
        >
          {/* Sul telefono, dentro l'app, il simbolo sta nel pulsante centrale della barra in basso: qui solo il nome */}
          {!phoneApp && (
            <Box
              sx={{
                width: 34,
                height: 34,
                borderRadius: '9px',
                bgcolor: 'primary.main',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <LogoMark width={20} color={theme.palette.common.white} />
            </Box>
          )}
          <Typography
            sx={[
              {
                fontFamily: TITLE_FONT_FAMILY,
                fontWeight: 700,
                fontSize: '1rem',
                lineHeight: 1,
                ...(phoneApp ? {} : { [BELOW_360]: visuallyHidden }),
              },
              !phoneApp && onNarrowBar(visuallyHidden),
            ]}
          >
            LiftIndex
          </Typography>
        </Box>

        {/* Centro: nav desktop, nascosta su mobile (su mobile la navigazione è in BottomNav) */}
        {!isMobile && (
          <Box ref={centerRef} sx={{ display: 'flex', alignItems: 'center', gap: 3, justifySelf: 'center' }}>
            {authVerified && showAppNav && navItems.map((item) => (
              <Button
                key={item.path}
                component={RouterLink}
                to={item.path}
                disableRipple
                aria-current={isActive(item.path) ? 'page' : undefined}
                sx={{
                  minWidth: 0,
                  px: 0,
                  py: 1,
                  fontSize: '0.875rem',
                  fontWeight: isActive(item.path) ? 600 : 500,
                  color: isActive(item.path) ? 'primary.text' : 'text.secondary',
                  borderRadius: 0,
                  borderBottom: '2px solid',
                  borderColor: isActive(item.path) ? 'primary.main' : 'transparent',
                  '&:hover': {
                    backgroundColor: 'transparent',
                    color: 'primary.text',
                  },
                }}
              >
                {t(item.label)}
              </Button>
            ))}
          </Box>
        )}

        {/* Destra: toggle tema, avatar / auth — stessa struttura su mobile e desktop */}
        <Box sx={{ display: 'flex', flexWrap: { xs: 'wrap', md: 'nowrap' }, justifyContent: 'flex-end', alignItems: 'center', gap: 1.5, justifySelf: 'end', ml: { xs: 'auto', sm: 0 }, position: 'relative' }} ref={rightRef}>
          {/* Desktop: pulsante diviso. «Inizia allenamento» («Riprendi» con uno a metà) e, a parte, il menu delle altre azioni */}
          {hasMainButton && (
            <>
              <ButtonGroup variant="contained" disableElevation ref={groupRef}>
                <MainActionButton iconOnly={iconOnly} action={mainAction} />
                <Button
                  aria-label={t('nav.more_actions')}
                  aria-haspopup="menu"
                  aria-expanded={moreAnchor ? 'true' : 'false'}
                  onClick={(event) => setMoreAnchor(event.currentTarget)}
                  sx={{ px: 0.5, minWidth: 40 }}
                >
                  <ArrowDropDownIcon />
                </Button>
              </ButtonGroup>
              <Menu anchorEl={moreAnchor} open={Boolean(moreAnchor)} onClose={() => setMoreAnchor(null)}>
                {actions.filter((action) => !action.main).map((action) => (
                  <MenuItem key={action.key} {...centerActionProps(action, () => setMoreAnchor(null))}>
                    <ListItemIcon><action.Icon fontSize="small" /></ListItemIcon>
                    <ListItemText>{action.label}</ListItemText>
                  </MenuItem>
                ))}
              </Menu>
              {/* Righello: il gruppo con la scritta intera, invisibile, solo per misurarne la larghezza */}
              <ButtonGroup
                ref={rulerRef}
                variant="contained"
                disableElevation
                aria-hidden="true"
                sx={{ position: 'absolute', top: 0, right: 0, visibility: 'hidden', pointerEvents: 'none', width: 'max-content' }}
              >
                <Button component="span" tabIndex={-1} startIcon={<mainAction.Icon />} sx={MAIN_BUTTON_SX}>{mainAction.label}</Button>
                <Button component="span" tabIndex={-1} sx={{ px: 0.5, minWidth: 40 }}><ArrowDropDownIcon /></Button>
              </ButtonGroup>
            </>
          )}
          <Tooltip title={mode === 'light' ? t('nav.dark_mode') : t('nav.light_mode')}>
            <IconButton
              onClick={toggleThemeMode}
              size="small"
              sx={{
                width: 40,
                height: 40,
                ml: 1,
                ...(onRed
                  ? { color: 'common.white', bgcolor: 'transparent', '&:hover': { bgcolor: (theme) => alpha(theme.palette.common.white, 0.16) } }
                  : { color: 'text.secondary', bgcolor: 'navToggle.bg', '&:hover': { bgcolor: 'navToggle.hover' } }),
              }}
            >
              {mode === 'light' ? <DarkModeIcon fontSize="small" /> : <LightModeIcon fontSize="small" />}
            </IconButton>
          </Tooltip>

          {authVerified && showAppNav && (
            <Tooltip title={t('nav.account')}>
              <IconButton
                component={RouterLink}
                to="/account"
                aria-current={onAccountPage ? 'page' : undefined}
                sx={{
                  p: 0,
                  boxShadow: onAccountPage ? `0 0 0 2px ${theme.palette.common.white}, 0 0 0 4px ${theme.palette.primary.main}` : 'none',
                }}
              >
                <Avatar
                  sx={{
                    width: 34,
                    height: 34,
                    bgcolor: onRed ? 'common.white' : 'ink',
                    color: onRed ? 'primary.main' : 'onInk',
                    fontSize: '0.875rem',
                    fontWeight: 700,
                    fontFamily: TITLE_FONT_FAMILY,
                  }}
                >
                  {initials}
                </Avatar>
              </IconButton>
            </Tooltip>
          )}

          {!isLoggedIn && loading && (
            <CircularProgress size={22} sx={{ color: 'text.secondary' }} />
          )}

          {/* Sulla pagina di accesso o di registrazione non si ripete il bottone della pagina stessa */}
          {authVerified && !isLoggedIn && (
            <Box sx={{ display: 'flex', flexWrap: { xs: 'wrap', md: 'nowrap' }, justifyContent: 'flex-end', alignItems: 'center', gap: { xs: 0.5, sm: 1.5 } }}>
              {barePath !== '/login' && (
                <Button
                  component={RouterLink}
                  to={withNext('/login')}
                  sx={{ color: 'text.secondary', fontWeight: 500, fontSize: '0.875rem', px: SIGN_IN_PX }}
                >
                  {t('nav.login')}
                </Button>
              )}
              {barePath !== '/register' && (
                <Button
                  variant={onAccessPage ? 'text' : 'contained'}
                  component={RouterLink}
                  to={withNext('/register')}
                  sx={onAccessPage ? { color: 'text.secondary', fontWeight: 500, fontSize: '0.875rem', px: SIGN_IN_PX } : { fontSize: '0.875rem', px: SIGN_IN_PX }}
                >
                  {t('nav.register')}
                </Button>
              )}
            </Box>
          )}
        </Box>
      </Toolbar>
    </AppBar>
  );
};

export default Navbar;
