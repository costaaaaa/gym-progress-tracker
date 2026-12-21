import { useCallback, useEffect, useRef } from 'react';
import { focusedElement, isTextField } from '../../utils/focus';

// Tastiera dell'iPhone. Safari non rimpicciolisce il layout viewport (window.innerHeight resta quello): con la tastiera aperta si
// accorcia solo il viewport visibile (visualViewport), e cambia con un evento `resize`. Qui: aspettare che la tastiera si chiuda prima di
// aprire una finestra (useAfterKeyboard) e tenere i campi della serie sopra la tastiera (useFieldsAboveKeyboard).

// Tetto dell'attesa della chiusura: se Safari non manda il resize, la finestra si apre comunque
export const KEYBOARD_WAIT_MS = 500;
// Sotto questa altezza non è la tastiera (barre del browser)
const KEYBOARD_MIN_PX = 120;
// Dopo uno scorrimento a mano, una tastiera di altezza diversa (altro tipo di tastiera) cambia almeno di tanto: una differenza minore non riposiziona la pagina
const KEYBOARD_CHANGE_PX = 40;
// Aria fra il blocco e il bordo della parte visibile
const MARGIN_PX = 8;

// Altezza della tastiera, 0 se chiusa. Senza visualViewport (desktop) o con la pagina ingrandita a due dita (scale diverso da 1,
// cambiano anche height e offsetTop) vale 0: niente da fare.
export const keyboardHeight = () => {
  const viewport = window.visualViewport;
  if (!viewport || viewport.scale !== 1) return 0;
  const covered = window.innerHeight - viewport.height;
  return covered >= KEYBOARD_MIN_PX ? covered : 0;
};

// Fa `run` quando la tastiera è chiusa. Decide la tastiera, non il fuoco: il browser sposta il fuoco già al mousedown, quindi al click
// il campo può non averlo più (è passato al bottone, o al body) con la tastiera ancora aperta, in chiusura. Se la tastiera è aperta
// aspetta il resize che riporta l'altezza piena (al più KEYBOARD_WAIT_MS), togliendo il fuoco dal campo se lo ha ancora (Safari iOS
// non dà il fuoco ai bottoni); a tastiera chiusa `run` parte subito. Ritorna come annullare l'attesa, o null se è già partito.
export const afterKeyboardCloses = (run) => {
  if (keyboardHeight() === 0) {
    run();
    return null;
  }
  const viewport = window.visualViewport;
  let timer;
  const cancel = () => {
    clearTimeout(timer);
    viewport.removeEventListener('resize', onResize);
  };
  const onResize = () => {
    if (keyboardHeight() === 0) {
      cancel();
      run();
    }
  };
  viewport.addEventListener('resize', onResize);
  timer = setTimeout(() => {
    cancel();
    run();
  }, KEYBOARD_WAIT_MS);
  const field = focusedElement();
  if (isTextField(field)) field.blur();
  return cancel;
};

// La sola attesa in corso, di tutta la schermata: un secondo tocco (sullo stesso bottone o su un altro) mentre si aspetta non apre altro
let waiting = null;

// Per i bottoni che aprono una finestra dalla schermata della serie: `afterKeyboard(e.currentTarget, () => apri())`. Aspetta la tastiera
// chiusa, poi dà il fuoco al bottone e apre: la finestra, chiudendosi, riporta il fuoco al bottone (Safari non lo dà al tocco, e senza
// il bottone avrebbe il body). Il fuoco va dopo l'attesa, non prima: darlo mentre un campo ha il fuoco fa chiudere la tastiera sotto la
// finestra che si apre. Smontato durante l'attesa, l'attesa si annulla e la finestra non si apre.
export function useAfterKeyboard() {
  const mine = useRef(null);
  useEffect(() => () => { mine.current?.(); }, []);
  return useCallback((button, run) => {
    if (waiting) return;
    const cancel = afterKeyboardCloses(() => {
      waiting = null;
      mine.current = null;
      button.focus();
      run();
    });
    if (!cancel) return;
    const stop = () => {
      cancel();
      waiting = null;
      mine.current = null;
    };
    waiting = stop;
    mine.current = stop;
  }, []);
}

// Porta nella parte visibile (sopra la tastiera) il blocco che va da `startRef` (inizio dei campi) a `endRef` (fine di «Conferma serie»)
// quando un campo del blocco prende il fuoco o la tastiera cambia altezza; se il blocco non ci sta, almeno il campo a fuoco con la sua
// etichetta. Non scorre se è già visibile, a ogni carattere, con la pagina ingrandita a due dita, né per un cambio piccolo della
// tastiera dopo che l'utente ha scorso a mano. Ritorna il ref di un elemento da
// mettere in fondo alla pagina: ci si dà l'altezza della tastiera finché è aperta, così la pagina ha la corsa per scorrere.
// Le posizioni di getBoundingClientRect sono quelle del layout viewport, come l'offsetTop del visualViewport.
export function useFieldsAboveKeyboard(startRef, endRef) {
  const spacerRef = useRef(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return undefined;
    let lastKeyboard = keyboardHeight();
    let spacer = 0;
    // L'utente ha scorso a mano dopo l'ultimo riposizionamento: un cambio piccolo della tastiera non riporta la pagina indietro
    let scrolledByHand = false;
    const setSpacer = (px) => {
      if (px === spacer || !spacerRef.current) return;
      spacer = px;
      spacerRef.current.style.height = `${px}px`;
    };
    const reveal = () => {
      // Ingrandita a due dita keyboardHeight() vale 0 come a tastiera chiusa, ma non lo è: non si tocca niente
      if (viewport.scale !== 1) return;
      const keyboard = keyboardHeight();
      setSpacer(keyboard);
      const field = focusedElement();
      if (keyboard === 0 || !isTextField(field) || !startRef.current?.contains(field)) return;
      const visibleTop = viewport.offsetTop + MARGIN_PX;
      const visibleBottom = viewport.offsetTop + viewport.height - MARGIN_PX;
      let { top } = startRef.current.getBoundingClientRect();
      let { bottom } = endRef.current.getBoundingClientRect();
      if (bottom - top > visibleBottom - visibleTop) {
        ({ top, bottom } = (field.closest('.MuiFormControl-root') ?? field).getBoundingClientRect());
      }
      const delta = bottom > visibleBottom ? bottom - visibleBottom : Math.min(0, top - visibleTop);
      if (delta === 0) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollBy({ top: delta, behavior: reduced ? 'auto' : 'smooth' });
    };
    const onFocusIn = () => {
      scrolledByHand = false;
      lastKeyboard = viewport.scale === 1 ? keyboardHeight() : lastKeyboard;
      reveal();
    };
    const onResize = () => {
      if (viewport.scale !== 1) return;
      const keyboard = keyboardHeight();
      setSpacer(keyboard);
      if (keyboard === lastKeyboard) return;
      // Una tastiera che si apre in più passi (270, poi 300) cambia di poco: finché non si è scorso a mano la pagina la segue; dopo, solo
      // una tastiera davvero diversa o che si apre/chiude la riporta
      const small = Math.abs(keyboard - lastKeyboard) < KEYBOARD_CHANGE_PX && (keyboard === 0) === (lastKeyboard === 0);
      if (small && scrolledByHand) return;
      lastKeyboard = keyboard;
      scrolledByHand = false;
      reveal();
    };
    // Scorrere con il dito o la rotella (lo scrollBy dell'hook non manda questi eventi)
    const onScrollByHand = () => { scrolledByHand = true; };
    document.addEventListener('focusin', onFocusIn);
    viewport.addEventListener('resize', onResize);
    window.addEventListener('touchmove', onScrollByHand, { passive: true });
    window.addEventListener('wheel', onScrollByHand, { passive: true });
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      viewport.removeEventListener('resize', onResize);
      window.removeEventListener('touchmove', onScrollByHand);
      window.removeEventListener('wheel', onScrollByHand);
    };
  }, [startRef, endRef]);
  return spacerRef;
}
