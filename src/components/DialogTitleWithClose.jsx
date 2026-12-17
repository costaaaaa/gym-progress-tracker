import { Box, DialogTitle, IconButton } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { useTranslation } from 'react-i18next';

// Il titolo di una finestra con la X di chiusura a destra, che resta in testata mentre il contenuto scorre. `id` è quello che la
// finestra passa ad `aria-labelledby`: lo porta solo l'intestazione, e la X le sta accanto e non dentro, così il nome della finestra per
// il lettore di schermo resta il testo del titolo. `sx` va sul titolo (colore, spazio sotto). La X eredita il colore dalla finestra.
// Con la chiusura bloccata (`blocked`: un salvataggio o una richiesta in corso) la X non chiude e resta un pulsante normale con
// `aria-disabled`: un pulsante `disabled` perderebbe il fuoco. Con il testo ingrandito il titolo va a capo e la X resta in alto a
// destra, da 44×44 px senza restringersi. L'anello del fuoco da tastiera è quello del tema per ogni ButtonBase.
export default function DialogTitleWithClose({ id, onClose, blocked = false, sx, children }) {
  const { t } = useTranslation();
  return (
    <Box sx={{ display: 'flex', alignItems: 'flex-start', flex: '0 0 auto' }}>
      <DialogTitle id={id} sx={[{ flex: '1 1 auto', minWidth: 0 }, ...(Array.isArray(sx) ? sx : [sx])]}>{children}</DialogTitle>
      <IconButton onClick={blocked ? undefined : onClose} aria-label={t('common.close')} aria-disabled={blocked || undefined} color="inherit"
        sx={{ width: 44, height: 44, flexShrink: 0, mt: 0.5, mr: 1, '&[aria-disabled="true"]': { opacity: 0.5 } }}>
        <CloseIcon />
      </IconButton>
    </Box>
  );
}
