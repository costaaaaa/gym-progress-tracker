import { useFocusColors } from './useFocusColors';
import { radius } from '../../theme/radius';
import RepsConfirmDialog from '../../components/RepsConfirmDialog';

// Gli stili della conferma delle ripetizioni nei colori del Focus
export const focusRepsConfirmProps = (colors) => ({
  paperSx: { bgcolor: colors.bgCard, color: colors.text, borderRadius: radius.xxl },
  titleSx: { color: colors.text },
  cancelSx: { color: colors.textSecondary },
  confirmSx: { color: colors.text },
});

// Conferma delle ripetizioni insolite del Focus (vedi components/RepsConfirmDialog)
export default function FocusRepsConfirmDialog(props) {
  const { colors } = useFocusColors();
  return <RepsConfirmDialog {...props} {...focusRepsConfirmProps(colors)} />;
}
