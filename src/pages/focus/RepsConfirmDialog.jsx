import { useFocusColors } from './useFocusColors';
import { focusRepsConfirmProps } from './setCorrectionAppearance';
import RepsConfirmDialog from '../../components/RepsConfirmDialog';

// Conferma delle ripetizioni insolite del Focus (vedi components/RepsConfirmDialog)
export default function FocusRepsConfirmDialog(props) {
  const { colors } = useFocusColors();
  return <RepsConfirmDialog {...props} {...focusRepsConfirmProps(colors)} />;
}
