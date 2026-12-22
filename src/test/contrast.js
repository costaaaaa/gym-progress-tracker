// Rapporto di contrasto WCAG 2.1. I colori sono rgb()/rgba()/#rrggbb, oppure già i loro canali.
const channels = (css) => {
  if (Array.isArray(css)) return css;
  return css.startsWith('#') ? [1, 3, 5].map((i) => parseInt(css.slice(i, i + 2), 16)) : css.match(/[\d.]+/g).map(Number);
};
const luminance = (color) => {
  const [r, g, b] = channels(color).slice(0, 3).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
// Un colore con trasparenza steso su un fondo opaco: i canali che si vedono
export const over = (color, base) => {
  const [r, g, b, a = 1] = channels(color);
  const under = channels(base);
  return [r, g, b].map((v, i) => v * a + under[i] * (1 - a));
};
