import { expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';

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

// Una finestra che si sta chiudendo resta nel documento per la dissolvenza, quindi cercarla subito dopo il clic non prova niente; ma
// MUI porta subito a `opacity: 0` (stile in riga) il contenitore e il fondale. Aperta davvero vuol dire che il contenitore non è
// trasparente: il controllo è sincrono e vale anche per le finestre dentro una pagina, dove il fuoco non ne esce. Non vede una
// chiusura che parte dopo il gesto (un gestore che chiude dopo un `await`): le guardie di oggi sono tutte sincrone.
export const expectDialogStillOpen = (dialog) => {
  expect(dialog.isConnected).toBe(true);
  expect(dialog.closest('.MuiDialog-container').style.opacity).not.toBe('0');
};

// Con la chiusura bloccata (richiesta in corso) la X è un pulsante normale con aria-disabled e non chiude: `onClose` (un mock, se la
// finestra lo ha) non parte e la finestra è ancora aperta (non trasparente). Per una finestra che si chiude da sé il secondo controllo è l'unico
export const expectXBlocked = (dialog, onClose) => {
  const x = closeX(dialog);
  expect(x.disabled).toBe(false);
  expect(x.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(x);
  if (onClose) expect(onClose).not.toHaveBeenCalled();
  expectDialogStillOpen(dialog);
};

// Come si controlla che la finestra sia aperta o chiusa (ultimo parametro di `itHoldsDismissWhileBusy`), a seconda di chi la chiude:
// una finestra con un `onClose` finto (il contesto della richiesta ha `onClose`: non chiamato = aperta, chiamato una volta = chiusa)...
export const onCloseMockState = {
  open: ({ onClose }) => expect(onClose).not.toHaveBeenCalled(),
  closed: ({ onClose }) => expect(onClose).toHaveBeenCalledTimes(1),
};
// ...e una finestra dentro una pagina, che si chiude da sé (aperta = non in dissolvenza, chiusa = tolta dal documento)
export const inPageDialogState = {
  open: () => expectDialogStillOpen(screen.getByRole('dialog')),
  closed: () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull()),
};

// Con la richiesta in corso (e «Annulla» spento) Esc e il clic fuori non chiudono; a richiesta finita «Annulla» si riaccende, la finestra
// è ancora aperta (non l'ha chiusa la fine della richiesta) e il gesto la chiude. `start()` porta la finestra alla richiesta in corso e dà
// il contesto che passa agli altri, `finish(context)` fa finire la richiesta, `state.open(context)` e `state.closed(context)` controllano
// che la finestra sia aperta o chiusa.
export const itHoldsDismissWhileBusy = (what, start, finish, state) => {
  it.each(DISMISS_GESTURES)(`${what} %s non chiude; a richiesta finita chiude di nuovo`, async (_route, dismiss) => {
    const context = await start();
    dismiss(screen.getByRole('dialog'));
    await state.open(context);
    await finish(context);
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Annulla' }).disabled).toBe(false));
    await state.open(context);
    dismiss(screen.getByRole('dialog'));
    await state.closed(context);
  });
};
