// Il fuoco dell'elemento è "da tastiera" (:focus-visible)? Per mouse e tocco il browser dice di no.
// Se il browser non conosce il selettore si risponde di sì: il caso prudente per chi usa la tastiera.
export const isKeyboardFocus = (element) => {
  if (!element) return true;
  try {
    return element.matches(':focus-visible');
  } catch {
    return true;
  }
};

// L'elemento che ha davvero il fuoco, o null se non ce l'ha nessuno (il browser lo lascia sul <body>
// quando l'elemento che l'aveva sparisce).
export const focusedElement = () => {
  const active = document.activeElement;
  return active && active !== document.body ? active : null;
};

// Porta alla vista un punto della pagina (per id) e gli dà il fuoco: per i collegamenti che puntano a un blocco già presente
export const scrollToAndFocus = (id) => {
  const target = document.getElementById(id);
  target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  target?.focus();
};

// Campo in cui si scrive (con il fuoco apre la tastiera del telefono)
export const isTextField = (element) => Boolean(element) && (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.isContentEditable === true);

// Toglie il fuoco da un campo di testo prima che la schermata cambi, e lo dà al titolo (h1) della pagina: così la tastiera si chiude
// adesso, non quando il campo viene smontato. La pagina torna in cima: con la tastiera era scorsa e aveva uno spazio in fondo, che
// sparisce con la tastiera; la nuova schermata parte dal titolo. Se il fuoco non è in un campo non fa niente.
export const leaveTextField = () => {
  const field = focusedElement();
  if (!isTextField(field)) return;
  const heading = document.querySelector('main h1');
  if (heading) heading.focus();
  else field.blur();
  window.scrollTo(0, 0);
};
