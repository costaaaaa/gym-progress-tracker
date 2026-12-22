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

// Campo in cui si scrive (con il fuoco apre la tastiera del telefono): input e textarea. In Focus non ci sono input che la tastiera non
// la aprono (caselle, radio) né campi contentEditable, quindi il tipo dell'input non si guarda.
export const isTextField = (element) => Boolean(element) && (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA');

// Il fuoco sul titolo (h1) della pagina e la pagina in cima: per ogni cambio di schermata, senza guardare dov'era il fuoco (il bottone che
// l'aveva si disattiva e il fuoco cadrebbe sul body). Se c'è un campo di testo a fuoco, il fuoco sul titolo lo toglie dal campo adesso,
// non quando il campo viene smontato: la tastiera inizia a chiudersi subito e non a metà del cambio. La pagina era scorsa e aveva uno
// spazio in fondo, che sparisce con la tastiera; la schermata nuova parte dal titolo.
export const focusTitle = () => {
  const field = focusedElement();
  const heading = document.querySelector('main h1');
  if (heading) heading.focus();
  else if (isTextField(field)) field.blur();
  window.scrollTo(0, 0);
};

// Come focusTitle, ma solo se un campo di testo ha il fuoco: per quando il fuoco è tornato al campo da solo (una finestra chiusa
// nel frattempo lo riporta dov'era)
export const leaveTextField = () => {
  if (isTextField(focusedElement())) focusTitle();
};
