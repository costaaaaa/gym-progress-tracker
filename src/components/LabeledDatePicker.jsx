import useMediaQuery from '@mui/material/useMediaQuery';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { usePickersTranslations } from '@mui/x-date-pickers/hooks';

// Puntatore preciso: selettore da tastiera sul campo (variante desktop). Altrimenti il campo è di sola lettura e apre un dialogo.
const DESKTOP_QUERY = '@media (pointer: fine)';

// DatePicker con il nome accessibile giusto su telefono: lì MUI mette al campo aria-label «Scegli la data…»,
// che sostituisce l'etichetta visibile (2.5.3, 4.1.2). Qui il nome comincia con l'etichetta e continua con il
// testo di MUI (che dice anche la data scelta). Su desktop quel testo è il nome del pulsante del calendario:
// resta com'è. Da usare dentro DateLocalization.
// Con il testo ingrandito in una finestra stretta la data (10 caratteri) non sta più accanto al pulsante del calendario: il campo va a
// capo e il pulsante scende sotto la data, che tiene una base in `ch` (segue il carattere: 14 per «GG/MM/AAAA» con le lettere larghe).
// Niente `box-sizing: border-box` sull'input: ha un'altezza fissa e il suo rientro verticale la mangerebbe (il campo si schiaccia). A 100% sta tutto in una riga.
// Con il testo molto ingrandito (a 320 px, 200%) il campo è largo meno di 8,5 rem e «GG/MM/AAAA» con le lettere larghe esce ancora di 7 px:
// lì l'input perde il rientro a destra (14 px, il testo sta a sinistra) e si allarga sul rientro del campo (14 px, fatto per il pulsante, che qui
// sta sotto): a 320 px e 200% «GG/MM/AAAA» (217 px) aveva 208 px e il segnaposto restava tagliato, ora ne ha 222. Il campo è il contenitore della query, in rem come il testo; a 100% non
// è mai così stretto e nulla cambia. Essere un contenitore sulla larghezza vuole una larghezza data: i campi di chi lo usa sono `fullWidth`.
// Quando il pulsante va a capo sotto la data (sotto ~10 rem di campo a 200%, ~11,5 a 125%) la sua riga era alta 0,01em (l'altezza che MUI
// dà al contenitore del pulsante, con `max-height: 2em`) e il pulsante sbordava sopra sull'input e sotto sul testo d'aiuto: ora il
// contenitore ha l'altezza del pulsante (40 px a 100%, non più alto dell'input: in una riga sola nulla cambia).
const WRAP_SX = {
  containerType: 'inline-size',
  '& .MuiOutlinedInput-root': { flexWrap: 'wrap' },
  '& .MuiInputAdornment-root': { height: 'auto', maxHeight: 'none' },
  '& .MuiOutlinedInput-input': { width: 'auto', flex: '1 1 14ch', '@container (max-width: 8.5rem)': { paddingRight: '2px', marginRight: '-14px' } },
};

const LabeledDatePicker = ({ label, slotProps, ...props }) => {
  const translations = usePickersTranslations();
  const isDesktop = useMediaQuery(DESKTOP_QUERY, { defaultMatches: true });
  const localeText = isDesktop ? undefined : {
    openDatePickerDialogue: (value, utils, formattedDate) => `${label}, ${translations.openDatePickerDialogue(value, utils, formattedDate)}`,
  };
  const textField = { ...slotProps?.textField, sx: [WRAP_SX, slotProps?.textField?.sx] };
  return <DatePicker label={label} desktopModeMediaQuery={DESKTOP_QUERY} localeText={localeText} slotProps={{ ...slotProps, textField }} {...props} />;
};

export default LabeledDatePicker;
