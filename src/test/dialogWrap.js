// jsdom non valuta le query a contenitore e scarta container-type: si legge il testo delle regole che emotion ha scritto
// nel documento e si cerca quelle dell'elemento, in base alle sue classi
const css = () => [...document.querySelectorAll('style')].map((el) => el.textContent).join('');
const classesOf = (el) => [...el.classList];

// I pulsanti vanno a capo (flex-wrap: wrap) e le parole si spezzano solo dentro la query a contenitore stretto (19rem):
// a 100% la riga non cambia
export const wrapsOnlyInNarrowContainer = (actions) => {
  const text = css();
  return classesOf(actions).some((c) => new RegExp(`@container \\(max-width:\\s*19rem\\)\\{\\.${c}\\{[^}]*flex-wrap:wrap;overflow-wrap:anywhere`).test(text))
    && getComputedStyle(actions).flexWrap !== 'wrap' && getComputedStyle(actions).overflowWrap === 'normal';
};

// L'elemento è un contenitore sulla larghezza (container-type: inline-size)
export const isInlineContainer = (el) => classesOf(el).some((c) => new RegExp(`\\.${c}\\{[^}]*container-type:inline-size`).test(css()));
