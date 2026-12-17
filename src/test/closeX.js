import { expect } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';

// Controlli comuni alle finestre con una scelta (X in testata + pulsanti in fondo). `dialog` è l'elemento `role="dialog"`.

// I due gesti che chiudono la finestra dall'`onClose` del `Dialog`, oltre alla X: nome per `it.each`, e il gesto sulla finestra data.
export const DISMISS_GESTURES = [
  ['Esc', (dialog) => fireEvent.keyDown(dialog, { key: 'Escape' })],
  ['il clic fuori', (dialog) => fireEvent.click(dialog.closest('.MuiDialog-root').querySelector('.MuiBackdrop-root'))],
];

export const closeX = (dialog) => within(dialog).getByRole('button', { name: 'Chiudi' });

// La X «Chiudi» sta in testata: fuori dall'intestazione (jsdom non vede l'aria-label di un pulsante annidato, quindi si controlla
// l'albero), nella stessa riga del titolo e non nel piede; ogni pulsante in `footer` c'è ancora in fondo.
export const expectXInHeader = (dialog, footer = []) => {
  const x = closeX(dialog);
  const title = dialog.querySelector('.MuiDialogTitle-root');
  expect(title).toBeTruthy();
  expect(title.contains(x)).toBe(false);
  expect(title.parentElement.contains(x)).toBe(true);
  expect(x.closest('.MuiDialogActions-root')).toBeNull();
  expect(x.querySelector('[data-testid="CloseIcon"]')).toBeTruthy();
  const actions = dialog.querySelector('.MuiDialogActions-root');
  if (footer.length) expect(actions).toBeTruthy();
  for (const name of footer) expect(within(actions).getByRole('button', { name })).toBeTruthy();
};

// Toccare la X fa quello che fa il pulsante di annullo: le stesse chiamate a `onClose` (un mock che la finestra non richiude), con gli
// stessi argomenti. L'evento del clic non conta: un gestore passato così com'è lo riceve, uno avvolto no.
const withoutEvents = (calls) => calls.map((args) => args.filter((a) => !(a && typeof a === 'object' && 'nativeEvent' in a)));

export const expectXActsLikeCancel = (dialog, cancelName, onClose) => {
  fireEvent.click(closeX(dialog));
  const viaX = withoutEvents(onClose.mock.calls);
  expect(viaX).toHaveLength(1);
  onClose.mockClear();
  fireEvent.click(within(dialog).getByRole('button', { name: cancelName }));
  expect(withoutEvents(onClose.mock.calls)).toEqual(viaX);
};

// Una finestra che si sta chiudendo resta nel documento per la dissolvenza, quindi cercarla subito dopo il clic non prova niente; ma il
// fuoco ne è già uscito (torna a chi l'aveva aperta). Aperta davvero vuol dire che il fuoco è ancora dentro.
export const expectDialogStillOpen = (dialog) => {
  expect(dialog.isConnected).toBe(true);
  // Il fuoco sta sul contenitore della finestra (non sul riquadro con `role="dialog"`) o su qualcosa dentro
  expect(dialog.closest('.MuiDialog-root').contains(document.activeElement)).toBe(true);
};

// Con la chiusura bloccata (richiesta in corso) la X è un pulsante normale con aria-disabled e non chiude: `onClose` (un mock, se la
// finestra lo ha) non parte e la finestra è ancora aperta (fuoco dentro). Per una finestra che si chiude da sé il secondo controllo è l'unico
export const expectXBlocked = (dialog, onClose) => {
  const x = closeX(dialog);
  expect(x.disabled).toBe(false);
  expect(x.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(x);
  if (onClose) expect(onClose).not.toHaveBeenCalled();
  expectDialogStillOpen(dialog);
};

// Per una finestra senza un `onClose` da spiare (una che sta dentro un'altra componente): una finestra che si chiude resta nel documento
// per la dissolvenza (225 ms), quindi si aspetta più della dissolvenza e poi la finestra deve esserci ancora.
export const expectDialogStillOpenAfterFade = async () => {
  await act(async () => { await new Promise((r) => setTimeout(r, 500)); });
  expect(screen.getByRole('dialog')).toBeTruthy();
};
