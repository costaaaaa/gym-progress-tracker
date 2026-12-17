// «Segnala un contenuto»: la X «Chiudi» in testata vale «Annulla», è bloccata mentre l'invio spegne «Annulla», e i pulsanti in fondo restano.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import ReportDialog from './ReportDialog';
import { expectXInHeader, expectXActsLikeCancel, expectXBlocked, DISMISS_GESTURES } from '../../test/closeX';
import { json } from '../../test/dom';

const MEMBERS = [{ username: 'mario88', is_me: true }, { username: 'luca', is_me: false }];
const mount = () => {
  const onClose = vi.fn();
  render(<ReportDialog open group={{ id: 7 }} members={MEMBERS} onClose={onClose} onSent={() => {}} />);
  return { onClose };
};
const dialogEl = () => screen.getByRole('dialog');

afterEach(() => vi.unstubAllGlobals());

describe('ReportDialog, la X «Chiudi» in testata', () => {
  it('è in testata, i pulsanti in fondo restano e il titolo è il nome della finestra', () => {
    mount();
    expectXInHeader(dialogEl(), ['Annulla', 'Invia']);
    expect(screen.getByRole('dialog', { name: 'Segnala un contenuto' })).toBeTruthy();
  });

  it('chiude come «Annulla»', () => {
    const { onClose } = mount();
    expectXActsLikeCancel(dialogEl(), 'Annulla', onClose);
  });

  // Invia con una richiesta che non risponde; `end()` la fa rispondere con un errore (la finestra resta aperta)
  const startSending = async () => {
    let end;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { end = () => resolve(json({ success: false, message: 'Non riuscito.' }, 400)); })));
    const { onClose } = mount();
    fireEvent.change(screen.getByLabelText(/^Perché è illecito/), { target: { value: 'Il nome è offensivo verso un gruppo' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /buona fede/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Invia' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(true));
    return { onClose, end: () => act(async () => { end(); }) };
  };

  it('con l\'invio in corso la X è aria-disabled e non chiude, come «Annulla» che è spento', async () => {
    const { onClose } = await startSending();
    expectXBlocked(dialogEl(), onClose);
  });

  it.each(DISMISS_GESTURES)('con l\'invio in corso %s non chiude; a richiesta finita chiude di nuovo', async (_route, dismiss) => {
    const { onClose, end } = await startSending();
    dismiss(dialogEl());
    expect(onClose).not.toHaveBeenCalled();
    await end();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(false));
    dismiss(dialogEl());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
