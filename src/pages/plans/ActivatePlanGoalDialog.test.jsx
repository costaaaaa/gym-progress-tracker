// Conferma prima di attivare una scheda che cambia l'obiettivo settimanale: titolo, la riga della regola, la X in testata che
// chiude senza attivare, «Annulla» e «Attiva» in fondo, tutto bloccato con la richiesta in corso, finestra aperta se il server
// rifiuta, con l'errore scritto dentro la finestra (regione `alert` letta anche a finestra aperta).
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, fireEvent, waitFor, act } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { expectXInHeader, expectXBlocked, closeX, DISMISS_GESTURES } from '../../test/closeX';
import ActivatePlanGoalDialog from './ActivatePlanGoalDialog';

const RISE = { from: 3, to: 4, rises: true };
const DROP = { from: 5, to: 3, rises: false };
const RISE_TEXT = 'L\'obiettivo settimanale passa da 3 a 4 allenamenti. Un cambio fatto da mercoledì a domenica vale dal lunedì successivo.';
const DROP_TEXT = 'L\'obiettivo settimanale passa da 5 a 3 allenamenti, da questa settimana.';
const show = ({ change = RISE, onClose = vi.fn(), onActivate = vi.fn().mockResolvedValue(true) } = {}) => {
  render(<ThemeModeProvider><ActivatePlanGoalDialog open change={change} onClose={onClose} onActivate={onActivate} /></ThemeModeProvider>);
  return { onClose, onActivate };
};
const dialog = () => screen.getByRole('dialog');
const button = (name) => screen.getByRole('button', { name });
// Una richiesta che non risponde finché non si chiama `end(esito)`
const pending = () => {
  let end;
  const onActivate = vi.fn(() => new Promise((resolve) => { end = resolve; }));
  return { onActivate, end: (result) => act(async () => { end(result); }) };
};

describe('ActivatePlanGoalDialog', () => {
  it('ha il titolo, la riga della salita e «Annulla» e «Attiva» in fondo; la X sta in testata', () => {
    show();
    expect(screen.getByRole('dialog', { name: 'Obiettivo settimanale' })).toBeTruthy();
    expect(screen.getByText(RISE_TEXT)).toBeTruthy();
    expectXInHeader(dialog(), ['Annulla', 'Attiva']);
  });

  it('se l\'obiettivo scende la riga dice «da questa settimana»', () => {
    show({ change: DROP });
    expect(screen.getByText(DROP_TEXT)).toBeTruthy();
  });

  it('«Attiva» chiama onActivate e, se il server accetta, chiude', async () => {
    const { onActivate, onClose } = show();
    fireEvent.click(button('Attiva'));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenLastCalledWith(expect.any(Function));
  });

  it('«Annulla» e la X chiudono senza chiamare onActivate', () => {
    const { onActivate, onClose } = show();
    fireEvent.click(button('Annulla'));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(closeX(dialog()));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onActivate).not.toHaveBeenCalled();
  });

  it.each(DISMISS_GESTURES)('%s chiude senza chiamare onActivate', (_route, dismiss) => {
    const { onActivate, onClose } = show();
    dismiss(dialog());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onActivate).not.toHaveBeenCalled();
  });

  it('se il server rifiuta (onActivate dà false) la finestra non si chiude e i pulsanti tornano accesi', async () => {
    const { onClose } = show({ onActivate: vi.fn().mockResolvedValue(false) });
    fireEvent.click(button('Attiva'));
    await waitFor(() => expect(button('Attiva').disabled).toBe(false));
    expect(button('Annulla').disabled).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  // L'errore della richiesta sta dentro la finestra: con la finestra aperta il resto della pagina è nascosto ai lettori di schermo
  describe('l\'errore della richiesta', () => {
    const TEXT = 'Scheda non trovata.';
    const refusing = (text = TEXT) => vi.fn(async (onError) => { onError(text); return false; });
    // La regione dell'errore, cercata dentro la finestra e senza `hidden`: quello che legge un lettore di schermo
    const region = () => within(dialog()).getByRole('alert');

    it('senza errore la regione c\'è, dentro la finestra, sotto la riga della regola, ed è vuota', () => {
      show();
      expect(region().textContent).toBe('');
      expect(screen.getByText(RISE_TEXT).compareDocumentPosition(region()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('se il server rifiuta il testo si legge dentro la finestra, che resta aperta, con i pulsanti accesi', async () => {
      const { onClose } = show({ onActivate: refusing() });
      fireEvent.click(button('Attiva'));
      await waitFor(() => expect(region().textContent).toBe(TEXT));
      expect(button('Attiva').disabled).toBe(false);
      expect(button('Annulla').disabled).toBe(false);
      expect(onClose).not.toHaveBeenCalled();
    });

    it('a ogni invio l\'errore si svuota prima della richiesta, e se cade di nuovo il testo torna', async () => {
      let end;
      const onActivate = vi.fn()
        .mockImplementationOnce(async (onError) => { onError(TEXT); return false; })
        .mockImplementationOnce((onError) => new Promise((resolve) => { end = () => { onError(TEXT); resolve(false); }; }));
      show({ onActivate });
      fireEvent.click(button('Attiva'));
      await waitFor(() => expect(region().textContent).toBe(TEXT));
      fireEvent.click(button('Attiva'));
      await waitFor(() => expect(onActivate).toHaveBeenCalledTimes(2));
      expect(region().textContent).toBe('');
      await act(async () => { end(); });
      expect(region().textContent).toBe(TEXT);
    });

    it('chiusa e riaperta la finestra non resta l\'errore di prima', async () => {
      const onActivate = refusing();
      const onClose = vi.fn();
      const view = render(<ThemeModeProvider><ActivatePlanGoalDialog open change={RISE} onClose={onClose} onActivate={onActivate} /></ThemeModeProvider>);
      fireEvent.click(button('Attiva'));
      await waitFor(() => expect(region().textContent).toBe(TEXT));
      const rerender = (open) => view.rerender(<ThemeModeProvider><ActivatePlanGoalDialog open={open} change={RISE} onClose={onClose} onActivate={onActivate} /></ThemeModeProvider>);
      rerender(false);
      rerender(true);
      expect(region().textContent).toBe('');
    });
  });

  describe('con la richiesta in corso', () => {
    const start = async () => {
      const { onActivate, end } = pending();
      const { onClose } = show({ onActivate });
      fireEvent.click(button('Attiva'));
      await waitFor(() => expect(button('Annulla').disabled).toBe(true));
      return { onActivate, onClose, end };
    };

    it('«Annulla» e «Attiva» sono spenti e un secondo tocco non manda un\'altra richiesta', async () => {
      const { onActivate } = await start();
      expect(button('Attiva').disabled).toBe(true);
      fireEvent.click(button('Attiva'));
      expect(onActivate).toHaveBeenCalledTimes(1);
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
      await waitFor(() => expect(button('Annulla').disabled).toBe(false));
      dismiss(dialog());
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});
