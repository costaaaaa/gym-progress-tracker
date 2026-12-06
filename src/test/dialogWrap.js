import { containerRulesOf } from './containerCss';

export { isInlineContainer } from './containerCss';

// I pulsanti vanno a capo (flex-wrap: wrap) e le parole si spezzano solo dentro la query a contenitore stretto (19rem):
// a 100% la riga non cambia
export const wrapsOnlyInNarrowContainer = (actions) => {
  const narrow = containerRulesOf(actions).find((r) => r.query === '(max-width: 19rem)');
  return !!narrow && narrow.body.includes('flex-wrap:wrap') && narrow.body.includes('overflow-wrap:anywhere')
    && getComputedStyle(actions).flexWrap !== 'wrap' && getComputedStyle(actions).overflowWrap === 'normal';
};
