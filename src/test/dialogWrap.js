import { containerRulesOf, isInlineContainer } from './containerCss';

// I pulsanti vanno a capo (flex-wrap: wrap) e le parole si spezzano solo dentro la query a contenitore stretto (19rem):
// a 100% la riga non cambia
// `grown`: un dialogo a larghezza piena che a 100% era già a posto: la soglia è 15,5 rem e a 100% non scatta mai (vedi dialogActionsWrap)
export const wrapsOnlyInNarrowContainer = (actions, { grown = false } = {}) => {
  const narrow = containerRulesOf(actions).find((r) => r.query === (grown ? '(max-width: 15.5rem)' : '(max-width: 19rem)'));
  return !!narrow && narrow.body.includes('flex-wrap:wrap') && narrow.body.includes('overflow-wrap:anywhere')
    && getComputedStyle(actions).flexWrap !== 'wrap' && getComputedStyle(actions).overflowWrap === 'normal';
};

// La finestra aperta si adatta al testo ingrandito: il testo si spezza anche dentro una parola lunga, i pulsanti vanno a capo
// con il contenitore stretto. `shrink`: la finestra prende la larghezza del contenuto (il contenitore è la radice del Dialog),
// altrimenti è a larghezza piena (il contenitore è la finestra stessa)
export const dialogReflows = ({ shrink = false, grown = false } = {}) => {
  const paper = document.querySelector('[role="dialog"]');
  const container = shrink ? paper.closest('.MuiDialog-root') : paper;
  const actions = paper.querySelector('.MuiDialogActions-root');
  return getComputedStyle(paper).overflowWrap === 'anywhere' && isInlineContainer(container) && wrapsOnlyInNarrowContainer(actions, { grown });
};
