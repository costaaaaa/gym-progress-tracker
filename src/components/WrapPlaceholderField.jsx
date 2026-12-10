import { TextField } from '@mui/material';
import { FIELD_INPUT_PADDING_Y } from '../theme/fieldHeight';

// Un campo di una riga il cui segnaposto, con il testo ingrandito, può non starci: l'<input> lo taglierebbe, la <textarea> lo
// manda a capo e si allunga di quanto serve (MUI misura il segnaposto quando il campo è vuoto). A 100% il segnaposto sta in una
// riga e il campo è alto come gli altri: il padding è quello dell'input del tema, non quello di una textarea.
// Resta un campo di una riga: Invio non va a capo e un testo incollato con degli a capo li perde. Invio invia il modulo, come in un
// campo di una riga: una textarea non lo fa da sola, quindi si preme il pulsante di invio del modulo (come l'invio implicito del
// browser: se il pulsante è spento non succede nulla; senza pulsante si invia il modulo). Il `onKeyDown` di chi lo usa gira prima:
// se ha già gestito Invio (`preventDefault`) non si invia. Non accetta `type`, `multiline` né `rows`.
// Con un'icona prima o dopo il testo il rientro sta sulla radice (14 px dal lato dell'icona) e l'input non ne ha da quel lato, come nel
// campo di una riga del tema.
const singleRowSx = ({ start, end }) => ({
  '& .MuiOutlinedInput-root': { padding: `0 ${end ? 14 : 0}px 0 ${start ? 14 : 0}px` },
  '& .MuiOutlinedInput-input': { padding: `${FIELD_INPUT_PADDING_Y} ${end ? 0 : 14}px ${FIELD_INPUT_PADDING_Y} ${start ? 0 : 14}px` },
});

export default function WrapPlaceholderField({ onChange, onKeyDown, sx, ...props }) {
  return (
    <TextField
      {...props}
      multiline
      minRows={1}
      sx={[singleRowSx({ start: !!props.InputProps?.startAdornment, end: !!props.InputProps?.endAdornment }), ...(Array.isArray(sx) ? sx : [sx])]}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.defaultPrevented) return;
        e.preventDefault();
        const { form } = e.target;
        if (!form) return;
        const submit = form.querySelector('button[type="submit"], input[type="submit"]');
        if (!submit) form.requestSubmit();
        else if (!submit.disabled) submit.click();
      }}
      onChange={(e) => {
        if (/[\r\n]/.test(e.target.value)) e.target.value = e.target.value.replace(/[\r\n]+/g, ' ');
        onChange?.(e);
      }}
    />
  );
}
