import { useTheme } from '@mui/material/styles';
import { useThemeMode } from '../../context/ThemeModeContext';
import { choiceColors } from '../../theme/choiceSx';

// Colori di Focus Mode dal tema MUI, condivisi da pagina e fasi
export function useFocusColors() {
  const theme = useTheme();
  const { mode } = useThemeMode();
  const isDarkMode = mode === 'dark';
  const colors = {
    bg: theme.palette.background.default,
    bgCard: theme.palette.background.paper,
    bgElevated: theme.palette.action.hover,
    // primary, primaryText, textSecondary, fieldBorder
    ...choiceColors(theme.palette),
    primaryDark: theme.palette.primary.dark,
    primaryContrast: theme.palette.primary.contrastText,
    text: theme.palette.text.primary,
    success: theme.palette.success.main,
    // Testo e spunta sul verde pieno
    onSuccess: theme.palette.success.contrastText,
    // Arancio come colore di un testo o di un'icona (4.5 : 1 sui fondi del tema)
    warningText: theme.palette.warning.text,
    border: theme.palette.divider,
  };
  return { colors, isDarkMode };
}
