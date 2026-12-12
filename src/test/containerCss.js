// jsdom non valuta le query a contenitore e scarta container-type: si legge il testo delle regole che emotion ha scritto
// nel documento e si cercano quelle dell'elemento, in base alle sue classi (non quelle di un altro elemento della pagina)
const css = () => [...document.querySelectorAll('style')].map((el) => el.textContent).join('');
const classesOf = (el) => [...el.classList];

// L'elemento è un contenitore sulla larghezza (container-type: inline-size)
export const isInlineContainer = (el) => classesOf(el).some((c) => new RegExp(`\\.${c}\\{[^}]*container-type:inline-size`).test(css()));

// Le regole a contenitore dell'elemento: [{ query: '(max-width: 19rem)', body: 'flex-wrap:wrap;...' }] (anche se la query ha altre regole accanto).
// Con `suffix` (es. ` .MuiButton-startIcon`) sono quelle dei suoi discendenti (`@container (...){.classe .Mui-figlio{...}}`).
// Una query a contenitore interroga l'antenato più vicino che è un contenitore, mai l'elemento stesso: se nessun antenato lo è,
// la regola non si applica mai e qui non conta
export const containerRulesOf = (el, suffix = '') => {
  let ancestor = el.parentElement;
  while (ancestor && !isInlineContainer(ancestor)) ancestor = ancestor.parentElement;
  if (!ancestor) return [];
  const text = css();
  return classesOf(el).flatMap((c) => [...text.matchAll(new RegExp(`@container (\\([^{]*\\))\\{(?:[^{}]*\\{[^}]*\\})*?\\.${c}${suffix}\\{([^}]*)\\}`, 'g'))].map((m) => ({ query: m[1], body: m[2] })));
};

// Le dichiarazioni che la regola di un campo (`.classe .MuiOutlinedInput-input{...}`) dà al suo input
export const inputRulesOf = (field) => {
  const text = css();
  return classesOf(field).flatMap((c) => [...text.matchAll(new RegExp(`\\.${c} \\.MuiOutlinedInput-input\\{([^}]*)\\}`, 'g'))].map((m) => m[1])).join(';');
};

// Le dichiarazioni che emotion ha scritto per l'elemento stesso (`.classe{...}`, senza query né figli)
export const ownRulesOf = (el) => {
  const text = css();
  return classesOf(el).flatMap((c) => [...text.matchAll(new RegExp(`\\.${c}\\{([^}]*)\\}`, 'g'))].map((m) => m[1])).join(';');
};

// Come ownRulesOf, ma solo le regole fuori da ogni `@container` e `@media` (quelle che valgono a ogni larghezza)
export const baseRulesOf = (el) => {
  const text = css();
  return classesOf(el).flatMap((c) => [...text.matchAll(new RegExp(`(?<!\\{)\\.${c}\\{([^}]*)\\}`, 'g'))].map((m) => m[1])).join(';');
};

// Le dichiarazioni che emotion ha scritto per i discendenti dell'elemento (`.classe .Mui-figlio{...}`), fuori da ogni query
export const descendantRulesOf = (el, child) => {
  const text = css();
  const escaped = child.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return classesOf(el).flatMap((c) => [...text.matchAll(new RegExp(`(?<!\\{)\\.${c} ${escaped}\\{([^}]*)\\}`, 'g'))].map((m) => m[1])).join(';');
};

// Le regole dell'elemento dentro `@supports (...)`: [{ query: '(width: 1cqw)', body: 'font-size:min(...);' }]
// Solo la forma `@supports (...)` con la regola dell'elemento subito dentro: `@supports not (...)` e le query annidate non contano
export const supportsRulesOf = (el) => {
  const text = css();
  return classesOf(el).flatMap((c) => [...text.matchAll(new RegExp(`@supports (\\([^{]*\\))\\{(?:[^{}]*\\{[^}]*\\})*?\\.${c}\\{([^}]*)\\}`, 'g'))].map((m) => ({ query: m[1], body: m[2] })));
};

// Le dichiarazioni dello pseudo-elemento o della pseudo-classe dell'elemento (`.classe::after{...}`, `.classe.Mui-focusVisible{...}`),
// nell'ordine in cui emotion le ha scritte (l'ultima vince a parità di selettore), fuori da ogni query
export const pseudoRulesOf = (el, pseudo) => {
  const text = css();
  const escaped = pseudo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return classesOf(el).flatMap((c) => [...text.matchAll(new RegExp(`(?<!\\{)\\.${c}${escaped}\\{([^}]*)\\}`, 'g'))].map((m) => m[1])).join(';');
};
