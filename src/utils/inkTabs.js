// Tab neutri: attivo in inchiostro con indicatore da 2px, il rosso del marchio non c'è.
// Stile da telefono come base (le tab si dividono la riga, l'icona sparisce, il testo può andare a capo
// ma non si taglia); da sm tab a larghezza del contenuto, con l'icona.
// Con il testo ingrandito le parole di tre o quattro tab non stanno in una riga: sotto 16 rem di larghezza (una query a
// contenitore in rem segue la dimensione del testo, una sulla finestra no) le tab vanno a capo come righe di pulsanti e la
// tab attiva si segna con un filo sotto di lei, perché l'indicatore di MUI è calcolato per una riga sola. A 100% la riga non cambia.
export const INK_TABS = {
  TabIndicatorProps: { sx: { height: 2, bgcolor: 'text.primary' } },
  sx: (theme) => ({
    minHeight: 0,
    containerType: 'inline-size',
    '@container (max-width: 16rem)': {
      '& .MuiTabs-flexContainer': { flexWrap: 'wrap' },
      '& .MuiTabs-indicator': { display: 'none' },
      '& .MuiTab-root.Mui-selected': { boxShadow: `inset 0 -2px 0 ${theme.palette.text.primary}` },
    },
    '& .MuiTab-root': {
      textTransform: 'none',
      fontSize: '1rem',
      fontWeight: 500,
      minHeight: 44,
      minWidth: 0,
      flexShrink: 1,
      flexGrow: 1,
      px: 1,
      lineHeight: 1.25,
      color: 'text.secondary',
      '&.Mui-selected': { color: 'text.primary', fontWeight: 600 },
      '& .MuiTab-iconWrapper': { color: 'text.secondary', display: 'none' },
      [theme.breakpoints.up('sm')]: {
        flexGrow: 0,
        px: 2,
        '& .MuiTab-iconWrapper': { display: 'inline-flex' },
      },
    },
  }),
};
