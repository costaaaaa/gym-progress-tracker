// Finestra «Elimina account»: stesso flusso e stesse conferme in Account e nella schermata di conferma email.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import DeleteAccountDialog from './DeleteAccountDialog';
import { notJson } from '../../test/dom';
import { expectXInHeader, expectXActsLikeCancel, expectXBlocked, itHoldsDismissWhileBusy, onCloseMockState } from '../../test/closeX';

const reply = (status, body) => vi.fn(() => Promise.resolve({ ok: status < 400, status, json: async () => body }));
const mount = (props = {}) => {
  const onClose = vi.fn();
  const onDeleted = vi.fn();
  render(<DeleteAccountDialog open onClose={onClose} onDeleted={onDeleted} {...props} />);
  return { onClose, onDeleted };
};
const confirmCheckbox = () => screen.getByRole('checkbox', { name: /Confermo di essere consapevole/ });
const deleteButton = () => screen.getByRole('button', { name: 'Elimina account' });

afterEach(() => vi.unstubAllGlobals());

describe('DeleteAccountDialog', () => {
  it('il bottone resta spento finché non si spunta la conferma', () => {
    mount();
    expect(deleteButton().disabled).toBe(true);
    fireEvent.click(confirmCheckbox());
    expect(deleteButton().disabled).toBe(false);
  });

  it('senza password non chiama il server e lo dice', () => {
    const fetchMock = reply(200, { success: true });
    vi.stubGlobal('fetch', fetchMock);
    mount();
    fireEvent.click(confirmCheckbox());
    fireEvent.click(deleteButton());
    expect(screen.getByText('La password è obbligatoria')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('con password e conferma elimina: manda la password, chiude e avvisa', async () => {
    const fetchMock = reply(200, { success: true });
    vi.stubGlobal('fetch', fetchMock);
    const { onClose, onDeleted } = mount();
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'Segreta!2026' } });
    fireEvent.click(confirmCheckbox());
    fireEvent.click(deleteButton());
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('api/user/delete.php');
    expect(JSON.parse(init.body)).toEqual({ password: 'Segreta!2026' });
  });

  it('password sbagliata: mostra il messaggio del server e resta aperta', async () => {
    vi.stubGlobal('fetch', reply(400, { success: false, message: 'Password non corretta.' }));
    const { onDeleted } = mount();
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'sbagliata' } });
    fireEvent.click(confirmCheckbox());
    fireEvent.click(deleteButton());
    expect(await screen.findByText('Password non corretta.')).toBeTruthy();
    expect(onDeleted).not.toHaveBeenCalled();
  });
});

describe('DeleteAccountDialog: la X «Chiudi» in testata', () => {
  const dialogEl = () => screen.getByRole('dialog');

  it('è in testata e i pulsanti in fondo restano', () => {
    mount();
    expectXInHeader(dialogEl(), ['Annulla', 'Elimina account']);
  });

  it('chiude come «Annulla»', () => {
    const { onClose } = mount();
    expectXActsLikeCancel(dialogEl(), 'Annulla', onClose);
  });

  // Elimina con una richiesta che non risponde; `end()` la fa rispondere con un errore (la finestra resta aperta)
  const startDeleting = async () => {
    let end;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => {
      end = () => resolve({ ok: false, status: 400, json: async () => ({ success: false, message: 'Password non corretta.' }) });
    })));
    const { onClose } = mount();
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'Segreta!2026' } });
    fireEvent.click(confirmCheckbox());
    fireEvent.click(deleteButton());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(true));
    return { onClose, end: () => act(async () => { end(); }) };
  };

  it('con l\'eliminazione in corso la X è aria-disabled e non chiude, come «Annulla» che è spento', async () => {
    const { onClose } = await startDeleting();
    expectXBlocked(dialogEl(), onClose);
  });

  itHoldsDismissWhileBusy('con l\'eliminazione in corso', startDeleting, ({ end }) => end(), onCloseMockState);
});

describe('DeleteAccountDialog: errore della richiesta', () => {
  const deleteWith = (fetchMock) => {
    vi.stubGlobal('fetch', fetchMock);
    const handlers = mount();
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'Segreta!2026' } });
    fireEvent.click(confirmCheckbox());
    fireEvent.click(deleteButton());
    return handlers;
  };

  it('rete assente: il testo tradotto, non quello del browser', async () => {
    deleteWith(vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    expect(await screen.findByText('Connessione non riuscita. Riprova.')).toBeTruthy();
    expect(screen.queryByText('Failed to fetch')).toBeNull();
  });

  it('errore del server (500): mostra il suo messaggio, non «Password non corretta», e la finestra resta aperta', async () => {
    const { onClose, onDeleted } = deleteWith(reply(500, { success: false, message: 'Errore interno del server.' }));
    expect(await screen.findByText('Errore interno del server.')).toBeTruthy();
    expect(screen.queryByText(/Password non corretta/)).toBeNull();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('risposta che non è JSON (504 in HTML): il server non risponde', async () => {
    deleteWith(vi.fn(() => Promise.resolve(notJson())));
    expect(await screen.findByText('Il server non risponde. Riprova tra poco.')).toBeTruthy();
  });
});
