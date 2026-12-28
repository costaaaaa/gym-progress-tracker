// Scelta sull'obiettivo settimanale prima di aggiungere un giorno: due risposte, la X in testata che chiude senza aggiungere,
// tutto bloccato con la richiesta in corso, finestra aperta se il server rifiuta, con l'errore scritto dentro la finestra
// (regione `alert` letta anche a finestra aperta).
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, fireEvent, waitFor, act } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { expectXInHeader, expectXBlocked, closeX, DISMISS_GESTURES } from '../../test/closeX';
import AddDayGoalDialog from './AddDayGoalDialog';

const choice = { from: 3, to: 4 };
const RAISE = 'Aggiungi e porta a 4';
const KEEP = 'Aggiungi e resta a 3';
const show = ({ onClose = vi.fn(), onAdd = vi.fn().mockResolvedValue(true) } = {}) => {
  render(<ThemeModeProvider><AddDayGoalDialog open choice={choice} onClose={onClose} onAdd={onAdd} /></ThemeModeProvider>);
  return { onClose, onAdd };
};
const dialog = () => screen.getByRole('dialog');
const button = (name) => screen.getByRole('button', { name });
// Una richiesta che non risponde finché non si chiama `end(esito)`
const pending = () => {
  let end;
  const onAdd = vi.fn(() => new Promise((resolve) => { end = resolve; }));
  return { onAdd, end: (result) => act(async () => { end(result); }) };
};

describe('AddDayGoalDialog', () => {
  it('ha il titolo, il testo con i due numeri e le due risposte; la X sta in testata', () => {
    show();
    expect(screen.getByRole('dialog', { name: 'Obiettivo settimanale' })).toBeTruthy();
    expect(screen.getByText('L\'obiettivo settimanale segue la scheda: da 3 a 4 allenamenti. Un cambio fatto da mercoledì a domenica vale dal lunedì successivo.')).toBeTruthy();
    expectXInHeader(dialog(), [RAISE, KEEP]);
  });

  it('«porta a» chiama onAdd(false) e «resta a» onAdd(true); riuscito chiude', async () => {
    const { onAdd, onClose } = show();
    fireEvent.click(button(RAISE));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onAdd).toHaveBeenLastCalledWith(false, expect.any(Function));
    fireEvent.click(button(KEEP));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
    expect(onAdd).toHaveBeenLastCalledWith(true, expect.any(Function));
  });

  it('la X chiude senza chiamare onAdd', () => {
    const { onAdd, onClose } = show();
    fireEvent.click(closeX(dialog()));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onAdd).not.toHaveBeenCalled();
  });

  it.each(DISMISS_GESTURES)('%s chiude senza chiamare onAdd', (_route, dismiss) => {
    const { onAdd, onClose } = show();
    dismiss(dialog());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('se il server rifiuta (onAdd dà false) la finestra non si chiude e le risposte tornano accese', async () => {
    const { onClose } = show({ onAdd: vi.fn().mockResolvedValue(false) });
    fireEvent.click(button(KEEP));
    await waitFor(() => expect(button(KEEP).disabled).toBe(false));
    expect(button(RAISE).disabled).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  // L'errore della richiesta sta dentro la finestra: con la finestra aperta il resto della pagina è nascosto ai lettori di schermo
  describe('l\'errore della richiesta', () => {
    const TEXT = 'Una scheda può avere al massimo 4 giorni.';
    // Una richiesta che scrive `text` con `onError` e dà false
    const refusing = (text = TEXT) => vi.fn(async (_keepGoal, onError) => { onError(text); return false; });
    // La regione dell'errore, cercata dentro la finestra e senza `hidden`: quello che legge un lettore di schermo
    const region = () => within(dialog()).getByRole('alert');

    it('senza errore la regione c\'è, dentro la finestra, sotto il testo della scelta, ed è vuota', () => {
      show();
      expect(region().textContent).toBe('');
      const text = screen.getByText('L\'obiettivo settimanale segue la scheda: da 3 a 4 allenamenti. Un cambio fatto da mercoledì a domenica vale dal lunedì successivo.');
      expect(text.compareDocumentPosition(region()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('se il server rifiuta il testo si legge dentro la finestra, che resta aperta, con le risposte accese', async () => {
      const { onClose } = show({ onAdd: refusing() });
      fireEvent.click(button(KEEP));
      await waitFor(() => expect(region().textContent).toBe(TEXT));
      expect(button(KEEP).disabled).toBe(false);
      expect(button(RAISE).disabled).toBe(false);
      expect(onClose).not.toHaveBeenCalled();
    });

    it('a ogni invio l\'errore si svuota prima della richiesta, e se cade di nuovo il testo torna', async () => {
      let end;
      const onAdd = vi.fn()
        .mockImplementationOnce(async (_keepGoal, onError) => { onError(TEXT); return false; })
        .mockImplementationOnce((_keepGoal, onError) => new Promise((resolve) => { end = () => { onError(TEXT); resolve(false); }; }));
      show({ onAdd });
      fireEvent.click(button(KEEP));
      await waitFor(() => expect(region().textContent).toBe(TEXT));
      fireEvent.click(button(RAISE));
      await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(2));
      expect(region().textContent).toBe('');
      await act(async () => { end(); });
      expect(region().textContent).toBe(TEXT);
    });

    it('se il secondo invio riesce la regione resta vuota e la finestra si chiude', async () => {
      const onAdd = vi.fn()
        .mockImplementationOnce(async (_keepGoal, onError) => { onError(TEXT); return false; })
        .mockResolvedValueOnce(true);
      const { onClose } = show({ onAdd });
      fireEvent.click(button(KEEP));
      await waitFor(() => expect(region().textContent).toBe(TEXT));
      fireEvent.click(button(KEEP));
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(region().textContent).toBe('');
    });

    it('chiusa e riaperta la finestra non resta l\'errore di prima, nemmeno su un\'altra scelta', async () => {
      const onAdd = refusing();
      const onClose = vi.fn();
      const view = render(<ThemeModeProvider><AddDayGoalDialog open choice={choice} onClose={onClose} onAdd={onAdd} /></ThemeModeProvider>);
      fireEvent.click(button(KEEP));
      await waitFor(() => expect(region().textContent).toBe(TEXT));
      const rerender = (open, withChoice) => view.rerender(<ThemeModeProvider><AddDayGoalDialog open={open} choice={withChoice} onClose={onClose} onAdd={onAdd} /></ThemeModeProvider>);
      rerender(false, choice);
      rerender(true, choice);
      expect(region().textContent).toBe('');
      fireEvent.click(button(KEEP));
      await waitFor(() => expect(region().textContent).toBe(TEXT));
      rerender(false, choice);
      rerender(true, { from: 4, to: 5 });
      expect(region().textContent).toBe('');
    });
  });

  describe('con la richiesta in corso', () => {
    const start = async () => {
      const { onAdd, end } = pending();
      const { onClose } = show({ onAdd });
      fireEvent.click(button(RAISE));
      await waitFor(() => expect(button(KEEP).disabled).toBe(true));
      return { onAdd, onClose, end };
    };

    it('le due risposte sono spente e un secondo tocco non manda un\'altra richiesta', async () => {
      const { onAdd } = await start();
      expect(button(RAISE).disabled).toBe(true);
      fireEvent.click(button(RAISE));
      expect(onAdd).toHaveBeenCalledTimes(1);
    });

    it('la X è aria-disabled e non chiude', async () => {
      const { onClose } = await start();
      expectXBlocked(dialog(), onClose);
    });

    it.each(DISMISS_GESTURES)('%s non chiude; a richiesta finita (rifiutata) chiude di nuovo', async (_route, dismiss) => {
      const { onClose, end } = await start();
      dismiss(dialog());
      expect(onClose).not.toHaveBeenCalled();
      await end(false);
      await waitFor(() => expect(button(KEEP).disabled).toBe(false));
      dismiss(dialog());
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});
