// L'anello del fuoco da tastiera per i contenitori che ricevono il fuoco da codice (tabIndex -1): solo con :focus-visible,
// mouse e tocco non vedono nulla.
export const FOCUS_RING = (theme) => ({
  '&:focus-visible': { outline: `2px solid ${theme.palette.text.primary}`, outlineOffset: '2px' },
});
