import { useFocusColors } from './useFocusColors';
import { choiceSx } from './choiceSx';
import TechniqueRow from '../../components/TechniqueRow';

// Le celle della tecnica nei colori del Focus; la scelta ha anche il grassetto (la cella ha larghezza fissa)
export const focusTechniqueCellSx = (colors) => (selected) => ({
  fontSize: '0.75rem', ...choiceSx(colors, selected), ...(selected && { fontWeight: 700 }),
});

// Riga della tecnica di intensità del Focus (vedi components/TechniqueRow)
export default function FocusTechniqueRow(props) {
  const { colors } = useFocusColors();
  return <TechniqueRow {...props} cellSx={focusTechniqueCellSx(colors)} />;
}
