// Le tre barre in alto della Focus (scelta del giorno, allenamento, riepilogo) devono avere le stesse misure:
// l'icona a sinistra sta nello stesso punto e le barre sono alte uguali. Valori scritti a mano (px: 1, py: 1 = 8 px; tasto 44 x 44).
export const FOCUS_BAR_EXPECTED = { padding: ['8px', '8px', '8px', '8px'], button: ['44px', '44px'] };

// Padding della barra (alto, destra, basso, sinistra) e misure del tasto a sinistra
export const focusBarMetrics = (button) => {
  const bar = getComputedStyle(button.parentElement);
  const btn = getComputedStyle(button);
  return { padding: [bar.paddingTop, bar.paddingRight, bar.paddingBottom, bar.paddingLeft], button: [btn.width, btn.height] };
};
