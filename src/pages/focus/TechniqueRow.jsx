import { useFocusColors } from './useFocusColors';
import { focusTechniqueCellSx } from './setCorrectionAppearance';
import TechniqueRow from '../../components/TechniqueRow';

// Riga della tecnica di intensità del Focus (vedi components/TechniqueRow)
export default function FocusTechniqueRow(props) {
  const { colors } = useFocusColors();
  return <TechniqueRow {...props} cellSx={focusTechniqueCellSx(colors)} />;
}
