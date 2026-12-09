import { TextField } from '@mui/material';
import FieldFitToText from './FieldFitToText';

// L'etichetta di un campo sta sopra il campo, a 14 px, peso 600 (ThemeModeContext, MuiInputLabel): se la colonna è più stretta della sua
// parola, il tema la spezza a metà parola. Il campo non scende sotto la larghezza della sua etichetta, nella lingua in uso
// (FieldFitToText: lì c'è il come): l'elemento nascosto ha lo stesso carattere dell'etichetta.
export const LABEL_RULER_SX = (theme) => ({ ...theme.typography.body1, fontSize: '0.875rem', fontWeight: 600 });

// Un campo con etichetta in una riga che va a capo. `basis`: la base nella riga, in rem (come `fieldInRow`); con 0 i campi della
// riga si dividono lo spazio in parti uguali finché le etichette stanno, come campi `flex: 1`.
export default function LabelFitField({ label, basis = 3.75, size = 'small', ...props }) {
  return (
    <FieldFitToText text={label} basis={basis} rulerSx={LABEL_RULER_SX}>
      <TextField label={label} size={size} {...props} />
    </FieldFitToText>
  );
}
