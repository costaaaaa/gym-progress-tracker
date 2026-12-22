import { useId, useRef, useState } from 'react';
import { IconButton, Menu, MenuItem, Box, Divider, alpha } from '@mui/material';
import { MoreHoriz as MoreIcon, SkipNext as SkipNextIcon, FastForward as FastForwardIcon, SwapHoriz as SwapIcon, Add as AddIcon, EditOutlined as EditIcon, FitnessCenterOutlined as PlatesIcon, PercentOutlined as PercentIcon } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { useFocusColors } from './useFocusColors';
import PlusTag from './PlusTag';
import { useAfterKeyboard } from './useKeyboard';

// Il solo «⋯» della barra: le azioni della serie in corso, che stavano sotto «Conferma serie». Le voci che aprono una
// finestra (Correggi, Dischi, Percentuali, Cambia, Aggiungi, Plus) partono a menu chiuso: la finestra ricorda il fuoco su «⋯» e lì lo riporta.
export default function ActionsMenu({ currentSlot, canEditSession, canSwap, canCorrect, canPlates, canPercent, onSkipWarmup, onSkipSet, onSkipExercise, onCorrectSet, onOpenPlates, onOpenPercent, onOpenPicker }) {
  const { t } = useTranslation();
  const { colors, isDarkMode } = useFocusColors();
  const menuId = useId();
  const [anchor, setAnchor] = useState(null);
  const afterClose = useRef(null);
  const afterKeyboard = useAfterKeyboard();
  const open = Boolean(anchor);

  const choose = (action, opensDialog = false) => {
    // Il menu si sta chiudendo ma le voci restano nel DOM: un secondo tocco non rilancia l'azione
    if (!open) return;
    setAnchor(null);
    if (opensDialog) afterClose.current = action;
    else action();
  };
  const onExited = () => {
    const action = afterClose.current;
    afterClose.current = null;
    action?.();
  };

  // Voci come sotto «Conferma serie» prima: in riscaldamento si salta tutto il riscaldamento; dalla seconda serie
  // allenante si salta la serie (saltare la prima equivale a saltare l'esercizio)
  const skips = [
    currentSlot.isWarmup && { label: t('focus.skip_warmup'), Icon: SkipNextIcon, action: onSkipWarmup },
    currentSlot.workingIndex > 0 && { label: t('focus.skip_set'), Icon: SkipNextIcon, action: onSkipSet },
    { label: t('focus.skip_exercise'), Icon: FastForwardIcon, action: onSkipExercise },
  ].filter(Boolean);
  // Solo con serie fatte da correggere; «Dischi» con lo strumento acceso e un esercizio che ha il calcolatore; «Percentuali» con un 1RM
  // dalle sessioni passate (li decide chi ospita il menu; «Percentuali» non dipende dagli strumenti né dal riscaldamento)
  const tools = [
    canCorrect && { label: t('focus.edit_set.menu_item'), Icon: EditIcon, action: onCorrectSet, opensWindow: true },
    canPlates && { label: t('focus.plates.menu_item'), Icon: PlatesIcon, action: onOpenPlates, opensWindow: true },
    canPercent && { label: t('percent_table.title'), Icon: PercentIcon, action: onOpenPercent, opensWindow: true },
  ].filter(Boolean);
  // Senza Plus nessuna delle due si può usare, e hanno lo stesso aspetto («Plus» a destra): niente motivo da dare. Con Plus, «Cambia» dopo
  // la prima serie non si può più usare: testo secondario (non una trasparenza, che toglierebbe contrasto) e il motivo sotto
  const swapBlocked = canEditSession && !canSwap;
  const pickers = [
    { mode: 'swap', label: t('focus.swap_exercise'), Icon: SwapIcon, reason: swapBlocked && t('focus.swap_reason') },
    { mode: 'add', label: t('focus.add_exercise'), Icon: AddIcon },
  ];
  // Dal tablet in su MUI riporta le voci ad altezza libera: i 48 px valgono a ogni larghezza
  // Con il testo al 200% le voci vanno a capo (MUI di base non lo fa: nowrap) invece di uscire dal menu
  // A fuoco da tastiera il fondo di MUI (12% di nero) porta il testo secondario di «Cambia» e «Plus» a 4,31 : 1 in chiaro: qui un 8%
  const itemSx = {
    minHeight: { xs: 48 }, gap: 1.75, color: colors.text, whiteSpace: 'normal', overflowWrap: 'anywhere',
    ...(!isDarkMode && { '&.Mui-focusVisible': { backgroundColor: (theme) => alpha(theme.palette.common.black, 0.08) } }),
  };
  // `fontSize: 22` sta scritto sull'elemento perché `fontSizeGuard.test.js` accetta i px solo su un elemento che finisce in `Icon`
  const iconOf = (Icon) => <Icon sx={{ fontSize: 22, color: colors.textSecondary }} />;
  // Tre gruppi separati da una linea; un gruppo senza voci non lascia la sua. Le linee sono `separator` fra le voci, non contenitori: così
  // le frecce di MUI (`MenuList`) passano di voce in voce e il menu resta fatto di sole voci e linee
  const row = ({ label, Icon, action, opensWindow }) => (
    <MenuItem key={label} onClick={() => choose(action, opensWindow)} sx={itemSx}>
      {iconOf(Icon)}{label}
    </MenuItem>
  );
  const groups = [skips.map(row), tools.map(row), pickers.map(({ mode, label, Icon, reason }) => (
    <MenuItem key={mode} onClick={() => choose(() => onOpenPicker(mode), true)} aria-label={canEditSession ? undefined : t('focus.plus_aria', { label })}
      aria-disabled={reason ? 'true' : undefined} sx={itemSx}>
      {iconOf(Icon)}
      {/* Il colore sta sul testo e non sulla voce: la pagina del Focus impone il suo a ogni `.MuiMenuItem-root` con `!important` */}
      <Box component="span" sx={{ minWidth: 0, ...(reason && { color: colors.textSecondary }) }}>
        {label}
        {reason && <Box component="span" sx={{ display: 'block', fontSize: '0.8125rem' }}>{reason}</Box>}
      </Box>
      {!canEditSession && <PlusTag sx={{ ml: 'auto', bgcolor: 'transparent', flexShrink: 0 }} />}
    </MenuItem>
  ))].filter((group) => group.length > 0);
  const items = groups.flatMap((group, i) => (i === 0 ? group : [<Divider key={`line-${i}`} component="li" />, ...group]));

  return (
    <>
      {/* Il fuoco va sul bottone prima di aprire: alcuni browser non lo danno al tocco, e il menu lo riporta dove l'ha trovato.
          Con un campo a fuoco e la tastiera aperta si aspetta che la tastiera si chiuda: aprendo il menu mentre si chiude, la pagina si
          sposta e il tocco dopo finisce su un'altra voce (causa probabile, non riprodotta). Il fuoco al bottone va dopo l'attesa. */}
      <IconButton onClick={(e) => { const button = e.currentTarget; afterKeyboard(button, () => setAnchor(button)); }} aria-label={t('focus.more_actions')} aria-haspopup="menu"
        aria-expanded={open} aria-controls={open ? menuId : undefined} sx={{ width: 44, height: 44, color: colors.textSecondary }}>
        <MoreIcon />
      </IconButton>
      {/* «Cambia» non disponibile resta raggiungibile con le frecce: toccandola si legge perché */}
      <Menu MenuListProps={{ id: menuId, disabledItemsFocusable: true, sx: { py: 0.75 } }} anchorEl={anchor} open={open} onClose={() => setAnchor(null)} transitionDuration={0} TransitionProps={{ onExited }}>
        {items}
      </Menu>
    </>
  );
}
