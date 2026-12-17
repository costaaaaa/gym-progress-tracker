import { Box, DialogTitle, IconButton, dialogContentClasses } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { useTranslation } from 'react-i18next';
import { DIALOG_TEXT_SX } from '../theme/dialogActionsWrap';

// Il titolo di una finestra con la X di chiusura a destra, che resta in testata mentre il contenuto scorre. `id` è quello che la
// finestra passa ad `aria-labelledby`: lo porta solo l'intestazione, e la X le sta accanto e non dentro, così il nome della finestra per
// il lettore di schermo resta il testo del titolo. `sx` va sul titolo (colore, spazio sotto). La X eredita il colore dalla finestra.
// Con la chiusura bloccata (`blocked`: un salvataggio o una richiesta in corso) la X non chiude e resta un pulsante normale con
// `aria-disabled`: un pulsante `disabled` perderebbe il fuoco. Con il testo ingrandito il titolo va a capo e la X resta in alto a
// destra, da 44×44 px senza restringersi; il titolo spezza da solo le parole lunghe (`overflowWrap`), anche in una finestra che non ha
// DIALOG_TEXT_SX, così non finisce sotto la X. L'anello del fuoco da tastiera è quello del tema per ogni ButtonBase.
// Spazio sotto il titolo: MUI toglie il padding sopra `DialogContent` quando segue subito il `DialogTitle` (non con `dividers`); qui
// in mezzo c'è il contenitore, quindi la stessa regola la rimette il contenitore (stesso risultato di prima, 0 px).
// Posizione della X: il suo riquadro (X_LINE) è alto quanto la prima riga del titolo (stesso carattere, altezza = interlinea in `em`)
// e parte dove parte quella riga (i 16 px di padding sopra il `DialogTitle`): la X ci sta centrata, anche con il testo ingrandito, e
// sporge sopra e sotto senza allungare la testata (un titolo con poco spazio sotto, come «Percentuali», resta alto quanto prima).
// Il titolo non ha padding a destra (`pr: 0`, che `sx` può ancora cambiare): i 24 px di MUI si sommerebbero al vuoto accanto all'icona
// della X e il titolo andrebbe a capo troppo presto; lo spazio tra testo e icona lo dà già il riquadro da 44 px della X.
// Carattere e padding sopra sono quelli che MUI dà al `DialogTitle` (h6, 16 px): `sx` non deve cambiarli, o la X si disallinea.
const X_LINE = {
  typography: 'h6', height: (theme) => `${theme.typography.h6.lineHeight}em`, mt: 2, mr: 1, flexShrink: 0,
  display: 'flex', alignItems: 'center',
};

export default function DialogTitleWithClose({ id, onClose, blocked = false, sx, children }) {
  const { t } = useTranslation();
  return (
    <Box sx={{
      display: 'flex', alignItems: 'flex-start', flex: '0 0 auto',
      [`& + .${dialogContentClasses.root}:not(.${dialogContentClasses.dividers})`]: { pt: 0 },
    }}>
      <DialogTitle id={id} sx={{ flex: '1 1 auto', minWidth: 0, pr: 0, ...DIALOG_TEXT_SX, ...sx }}>{children}</DialogTitle>
      <Box sx={X_LINE}>
        <IconButton onClick={blocked ? undefined : onClose} aria-label={t('common.close')} aria-disabled={blocked || undefined} color="inherit"
          sx={{ width: 44, height: 44, flexShrink: 0, '&[aria-disabled="true"]': { opacity: 0.5 } }}>
          <CloseIcon />
        </IconButton>
      </Box>
    </Box>
  );
}
