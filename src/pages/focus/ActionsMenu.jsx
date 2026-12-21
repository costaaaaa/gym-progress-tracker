import { useId, useRef, useState } from 'react';
import { IconButton, Menu, MenuItem, Box } from '@mui/material';
import { MoreHoriz as MoreIcon, SkipNext as SkipNextIcon, SwapHoriz as SwapIcon, Add as AddIcon, EditOutlined as EditIcon, FitnessCenterOutlined as PlatesIcon, PercentOutlined as PercentIcon } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { useFocusColors } from './useFocusColors';
import PlusTag from './PlusTag';
import { useAfterKeyboard } from './useKeyboard';

// Il solo «⋯» della barra: le azioni della serie in corso, che stavano sotto «Conferma serie». Le voci che aprono una
// finestra (Correggi, Dischi, Percentuali, Cambia, Aggiungi, Plus) partono a menu chiuso: la finestra ricorda il fuoco su «⋯» e lì lo riporta.
export default function ActionsMenu({ currentSlot, canEditSession, canSwap, canCorrect, canPlates, canPercent, onSkipWarmup, onSkipSet, onSkipExercise, onCorrectSet, onOpenPlates, onOpenPercent, onOpenPicker }) {
  const { t } = useTranslation();
  const { colors } = useFocusColors();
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
    currentSlot.isWarmup && { label: t('focus.skip_warmup'), action: onSkipWarmup },
    currentSlot.workingIndex > 0 && { label: t('focus.skip_set'), action: onSkipSet },
    { label: t('focus.skip_exercise'), action: onSkipExercise },
  ].filter(Boolean);
  const pickers = [
    { mode: 'swap', label: t('focus.swap_exercise'), icon: <SwapIcon />, faded: !canSwap },
    { mode: 'add', label: t('focus.add_exercise'), icon: <AddIcon /> },
  ];
  // Dal tablet in su MUI riporta le voci ad altezza libera: i 44 px valgono a ogni larghezza
  // Con il testo al 200% le voci vanno a capo (MUI di base non lo fa: nowrap) invece di uscire dal menu
  const itemSx = { minHeight: { xs: 44 }, gap: 1.5, color: colors.text, whiteSpace: 'normal', overflowWrap: 'anywhere' };

  return (
    <>
      {/* Il fuoco va sul bottone prima di aprire: alcuni browser non lo danno al tocco, e il menu lo riporta dove l'ha trovato.
          Con un campo a fuoco e la tastiera aperta si aspetta che la tastiera si chiuda: aprendo il menu mentre si chiude, la pagina si
          sposta e il tocco dopo finisce su un'altra voce (causa probabile, non riprodotta). Il fuoco al bottone va dopo l'attesa. */}
      <IconButton onClick={(e) => { const button = e.currentTarget; afterKeyboard(() => { button.focus(); setAnchor(button); }); }} aria-label={t('focus.more_actions')} aria-haspopup="menu"
        aria-expanded={open} aria-controls={open ? menuId : undefined} sx={{ width: 44, height: 44, color: colors.textSecondary }}>
        <MoreIcon />
      </IconButton>
      {/* «Cambia» non disponibile resta raggiungibile con le frecce: toccandola si legge perché */}
      <Menu MenuListProps={{ id: menuId, disabledItemsFocusable: true }} anchorEl={anchor} open={open} onClose={() => setAnchor(null)} transitionDuration={0} TransitionProps={{ onExited }}>
        {skips.map(({ label, action }) => (
          <MenuItem key={label} onClick={() => choose(action)} sx={itemSx}>
            <SkipNextIcon />{label}
          </MenuItem>
        ))}
        {/* Solo con serie fatte da correggere */}
        {canCorrect && (
          <MenuItem onClick={() => choose(onCorrectSet, true)} sx={itemSx}>
            <EditIcon />{t('focus.edit_set.menu_item')}
          </MenuItem>
        )}
        {/* Solo con lo strumento «Dischi» acceso e un esercizio che ha il calcolatore (lo decide chi ospita il menu) */}
        {canPlates && (
          <MenuItem onClick={() => choose(onOpenPlates, true)} sx={itemSx}>
            <PlatesIcon />{t('focus.plates.menu_item')}
          </MenuItem>
        )}
        {/* Solo con un 1RM dalle sessioni passate (lo decide chi ospita il menu); non dipende dagli strumenti né dal riscaldamento */}
        {canPercent && (
          <MenuItem onClick={() => choose(onOpenPercent, true)} sx={itemSx}>
            <PercentIcon />{t('percent_table.title')}
          </MenuItem>
        )}
        {pickers.map(({ mode, label, icon, faded }) => (
          <MenuItem key={mode} onClick={() => choose(() => onOpenPicker(mode), true)} aria-label={canEditSession ? undefined : t('focus.plus_aria', { label })}
            aria-disabled={canEditSession && faded ? 'true' : undefined} sx={itemSx}>
            <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0, ...(faded && { opacity: 0.45 }) }}>{icon}{label}</Box>
            {!canEditSession && <PlusTag sx={{ ml: 'auto', bgcolor: 'transparent', flexShrink: 0 }} />}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
