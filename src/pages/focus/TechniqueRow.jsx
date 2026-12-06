import { useFocusColors } from './useFocusColors';
import { focusTechniqueCellSx, FOCUS_TECHNIQUE_MIN_CELL_REM } from './focusAppearance';
import TechniqueRow from '../../components/TechniqueRow';

// Riga della tecnica di intensità del Focus (vedi components/TechniqueRow). Quattro celle in fila a 320 px (4,2 rem l'una: 67 px
// a dimensione normale); con il testo al 200% sono due per riga, così «Rest pause» sta nella sua cella.
export default function FocusTechniqueRow(props) {
  const { colors } = useFocusColors();
  return <TechniqueRow {...props} cellSx={focusTechniqueCellSx(colors)} minCellRem={FOCUS_TECHNIQUE_MIN_CELL_REM} />;
}
