import { useId } from 'react';
import { Box, Button, FormHelperText, InputAdornment, TextField, ToggleButton, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CheckIcon from '@mui/icons-material/Check';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import RestoreIcon from '@mui/icons-material/Restore';
import { useTranslation } from 'react-i18next';
import SettingOutcome from '../SettingOutcome';
import { fieldInRow } from '../../theme/fieldInRow';
import { radius } from '../../theme/radius';
import { BAR_MAX, BAR_STEP, CUSTOM_MAX, CUSTOM_NAME_MAX, PLATES_BY_UNIT } from '../../utils/plates';
import { CHIP_FONT, TITLE_FONT_FAMILY } from '../../utils/fonts';
import { formatWeight } from '../../utils/weightFormat';

const NBSP = ' ';

// Un disco: da 44 px, in Lexend come le altre scelte che si premono. Il valore non va mai a capo e il margine interno è
// stretto, così «1,25 kg» con la spunta sta in una colonna a 320 px. Non usa choiceSx (src/theme/choiceSx.js): lì una
// scelta spenta ha il testo secondario, qui un disco spento resta a testo pieno perché non deve sembrare disattivato.
const PLATE = { minHeight: 44, fontSize: '1rem', gap: 0.25, px: 0.5, whiteSpace: 'nowrap', color: 'text.primary', borderRadius: radius.md, ...CHIP_FONT };

// Un pulsante con testo lungo: se va a capo resta allineato a sinistra, accanto all'icona. A 320 px con il testo al 200%
// una parola che non sta nella colonna resta intera e il pulsante sporge di qualche pixel nel margine della finestra
// (resta dentro la finestra, senza scorrimento orizzontale): meglio di una parola spezzata a metà.
const WIDE_BUTTON = { minHeight: 44, fontSize: '1rem', textAlign: 'left' };

// L'etichetta del tema è da 14 px: nelle finestre delle preferenze nessun testo scende sotto i 16
const LABEL = { fontSize: '1rem' };

// Un blocco della finestra: il titolo (h3) e sotto il contenuto
const Block = ({ title, titleId, children }) => (
  <Box component="section" aria-labelledby={titleId} sx={{ mt: 2.5, '&:first-of-type': { mt: 0 } }}>
    <Typography id={titleId} component="h3" sx={{ fontFamily: TITLE_FONT_FAMILY, fontWeight: 700, fontSize: '1rem', mb: 0.5 }}>{title}</Typography>
    {children}
  </Box>
);

// La nota sotto un campo peso (l'errore o la conversione): sta sempre fuori dal campo, a tutta larghezza, e il campo vi è
// legato con aria-describedby
const WeightNote = ({ id, error, children }) => (
  children ? <FormHelperText id={id} error={error} sx={{ fontSize: '1rem', mx: 1.75 }}>{children}</FormHelperText> : null
);

const Help = ({ children }) => <Typography sx={{ fontSize: '1rem', color: 'text.secondary', mb: 1.5 }}>{children}</Typography>;

// Contenuto della finestra «Bilancieri e dischi», nell'unità di peso dell'account: tre blocchi (dischi accesi, pesi dei
// bilancieri del catalogo, bilancieri personalizzati) e «Ripristina predefiniti». `form` è usePlateSetupForm: la bozza e
// le mosse stanno lì, il salvataggio (Salva) lo mette in fondo chi ospita il contenuto (una finestra delle preferenze).
// Si apre dalle preferenze e, nella finestra «Dischi» di Focus, da un collegamento.
const PlateSetupOptions = ({ form }) => {
  const { t, i18n } = useTranslation();
  const ids = useId();
  const { unit, draft, errors, platesError, error, status } = form;
  const number = (n) => formatWeight(n, i18n.language, { unit: false });
  const max = number(BAR_MAX[unit]);
  const step = number(BAR_STEP);
  const catalog = draft.bars.filter((bar) => !bar.custom);
  const custom = draft.bars.filter((bar) => bar.custom);

  // Il testo della nota sotto un campo peso: l'errore, o per un personalizzato la nota di conversione
  const weightNote = (bar) => {
    if (errors[bar.key]?.weight) return t('plates.bars.weight_error', { step, max, unit });
    return bar.converted ? t('plates.custom.converted', { unit: unit === 'kg' ? 'lb' : 'kg' }) : undefined;
  };
  const noteIdOf = (bar) => `${ids}-note-${bar.key}`;

  // Un campo peso (del catalogo o di un personalizzato); la nota la disegna chi lo usa, con <WeightNote /> sotto il campo
  const weightField = (bar, label, ariaLabel, sx) => (
    <TextField
      label={label}
      size="small"
      value={bar.weightText}
      onChange={(e) => form.setWeight(bar.key, e.target.value)}
      error={Boolean(errors[bar.key]?.weight)}
      inputRef={form.fieldRef(`weight-${bar.key}`)}
      inputProps={{ inputMode: 'decimal', autoComplete: 'off', 'aria-label': ariaLabel, ...(weightNote(bar) ? { 'aria-describedby': noteIdOf(bar) } : {}) }}
      InputProps={{ endAdornment: <InputAdornment position="end">{unit}</InputAdornment> }}
      InputLabelProps={{ sx: LABEL }}
      sx={sx}
    />
  );

  return (
    <>
      <Block title={t('plates.discs.title')} titleId={`${ids}-discs`}>
        <Help>{t('plates.discs.help')}</Help>
        <Box
          role="group"
          aria-label={t('plates.discs.title')}
          sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(5.5rem, 100%), 1fr))', gap: 1 }}
        >
          {PLATES_BY_UNIT[unit].map((plate) => {
            const on = draft.plates.includes(plate);
            return (
              <ToggleButton
                key={plate}
                value={plate}
                selected={on}
                onChange={() => form.togglePlate(plate)}
                aria-label={t('plates.discs.item', { weight: `${number(plate)}${NBSP}${unit}` })}
                sx={PLATE}
              >
                {on && <CheckIcon fontSize="small" aria-hidden />}
                {number(plate)}{NBSP}{unit}
              </ToggleButton>
            );
          })}
        </Box>
        <Typography role="alert" sx={{ fontSize: '1rem', color: 'error.main', mt: platesError ? 1 : 0 }}>{platesError ? t('plates.discs.keep_one') : ''}</Typography>
      </Block>

      <Block title={t('plates.bars.title')} titleId={`${ids}-bars`}>
        <Help>{t('plates.bars.help', { step, max, unit })}</Help>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(9rem, 100%), 1fr))', gap: 1.5 }}>
          {catalog.map((bar) => {
            const name = t(`plates.bar.${bar.key}`);
            return (
              <Box key={bar.key}>
                {weightField(bar, name, t('plates.bars.weight_label', { name }))}
                <WeightNote id={noteIdOf(bar)} error={Boolean(errors[bar.key]?.weight)}>{weightNote(bar)}</WeightNote>
              </Box>
            );
          })}
        </Box>
      </Block>

      <Block title={t('plates.custom.title')} titleId={`${ids}-custom`}>
        <Help>{t('plates.custom.help', { max: CUSTOM_MAX })}</Help>
        {custom.map((bar) => {
          const name = bar.name.trim() || t('plates.custom.untitled');
          const nameInvalid = Boolean(errors[bar.key]?.name);
          return (
            <Box
              key={bar.key}
              role="group"
              aria-label={t('plates.custom.group', { name })}
              sx={{ pb: 1.5, mb: 1.5, borderBottom: '1px solid', borderColor: 'divider' }}
            >
              <TextField
                label={t('plates.custom.name')}
                size="small"
                fullWidth
                value={bar.name}
                onChange={(e) => form.setName(bar.key, e.target.value)}
                error={nameInvalid}
                helperText={nameInvalid ? t('plates.custom.name_error', { max: CUSTOM_NAME_MAX }) : undefined}
                inputRef={form.fieldRef(`name-${bar.key}`)}
                inputProps={{ autoComplete: 'off' }}
                InputLabelProps={{ sx: LABEL }}
                FormHelperTextProps={{ sx: { fontSize: '1rem' } }}
              />
              <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 1, mt: 1.5 }}>
                {weightField(bar, t('plates.custom.weight'), t('plates.bars.weight_label', { name }), fieldInRow(5))}
                <Button
                  type="button"
                  onClick={() => form.removeCustom(bar.key)}
                  aria-label={t('plates.custom.remove', { name })}
                  startIcon={<DeleteOutlineIcon />}
                  sx={{ minHeight: 44, fontSize: '1rem', px: 1, flexShrink: 0 }}
                >
                  {t('common.delete')}
                </Button>
              </Box>
              <WeightNote id={noteIdOf(bar)} error={Boolean(errors[bar.key]?.weight)}>{weightNote(bar)}</WeightNote>
            </Box>
          );
        })}
        <Button
          type="button"
          onClick={form.addCustom}
          disabled={custom.length >= CUSTOM_MAX}
          ref={form.fieldRef('add')}
          startIcon={<AddIcon />}
          sx={WIDE_BUTTON}
        >
          {t('plates.custom.add')}
        </Button>
      </Block>

      <Box sx={{ mt: 2.5 }}>
        <Button type="button" variant="outlined" onClick={form.restore} startIcon={<RestoreIcon />} sx={WIDE_BUTTON}>
          {t('plates.restore')}
        </Button>
      </Box>
      <SettingOutcome status={status} error={error} />
    </>
  );
};

export default PlateSetupOptions;
