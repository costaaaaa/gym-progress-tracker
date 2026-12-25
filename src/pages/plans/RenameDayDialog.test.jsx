// «Rinomina giorno»: il campo già compilato e selezionato, la lunghezza massima, nome vuoto o uguale, Invio, le chiusure senza
// salvare (X, Esc, sfondo, «Annulla»), tutto bloccato con la richiesta in corso e finestra aperta se il server rifiuta,
// con l'errore scritto dentro la finestra (regione `alert` letta anche a finestra aperta).
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, fireEvent, waitFor, act } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { expectXInHeader, expectXBlocked, closeX, DISMISS_GESTURES } from '../../test/closeX';
import RenameDayDialog from './RenameDayDialog';

const day = { id: 72, name: 'Giorno 2', day_order: 2, exercises: [] };
const show = ({ onClose = vi.fn(), onSave = vi.fn().mockResolvedValue(true), target = day, onExited } = {}) => {
  const view = render(<ThemeModeProvider><RenameDayDialog open day={target} onClose={onClose} onSave={onSave} onExited={onExited} /></ThemeModeProvider>);
  return { onClose, onSave, view };
};
const dialog = () => screen.getByRole('dialog');
const field = () => screen.getByLabelText('Nome del giorno');
const save = () => screen.getByRole('button', { name: 'Salva' });
const cancel = () => screen.getByRole('button', { name: 'Annulla' });
const type = (value) => fireEvent.change(field(), { target: { value } });
// Una richiesta che non risponde finché non si chiama `end(esito)`
const pending = () => {
  let end;
  const onSave = vi.fn(() => new Promise((resolve) => { end = resolve; }));
  return { onSave, end: (result) => act(async () => { end(result); }) };
};

describe('RenameDayDialog', () => {
  it('titolo «Rinomina giorno», la X in testata, «Annulla» e «Salva» in fondo', () => {
    show();
    expect(screen.getByRole('dialog', { name: 'Rinomina giorno' })).toBeTruthy();
    expectXInHeader(dialog(), ['Annulla', 'Salva']);
  });

  it('il campo «Nome del giorno» ha già il nome scritto, selezionato per intero, e maxLength 50', () => {
    show();
    expect(field().value).toBe('Giorno 2');
    expect(document.activeElement).toBe(field());
    expect(field().selectionStart).toBe(0);
    expect(field().selectionEnd).toBe('Giorno 2'.length);
    expect(field().getAttribute('maxlength')).toBe('50');
  });

  it('«Salva» manda il nome nuovo con il giorno e, se il server accetta, chiude', async () => {
    const { onSave, onClose } = show();
    type('Gambe');
    fireEvent.click(save());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(day, 'Gambe', expect.any(Function));
  });

  it('gli spazi in testa e in coda non si mandano', async () => {
    const { onSave } = show();
    type('   Gambe  ');
    fireEvent.click(save());
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(day, 'Gambe', expect.any(Function));
  });

  it('Invio nel campo salva', async () => {
    const { onSave, onClose } = show();
    type('Schiena');
    fireEvent.keyDown(field(), { key: 'Enter' });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(day, 'Schiena', expect.any(Function));
  });

  it('Invio durante la composizione di un tasto (IME) non salva', () => {
    const { onSave } = show();
    type('Schiena');
    fireEvent.keyDown(field(), { key: 'Enter', isComposing: true });
    expect(onSave).not.toHaveBeenCalled();
  });

  describe('nome vuoto', () => {
    it('con il campo vuoto «Salva» è spento, come in «Modifica scheda», e Invio non parte', () => {
      const { onSave, onClose } = show();
      type('');
      expect(save().disabled).toBe(true);
      fireEvent.keyDown(field(), { key: 'Enter' });
      expect(onSave).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('di soli spazi «Salva» non manda niente e la finestra resta aperta', () => {
      const { onSave, onClose } = show();
      type('    ');
      fireEvent.click(save());
      fireEvent.keyDown(field(), { key: 'Enter' });
      expect(onSave).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  describe('nome uguale a quello di prima', () => {
    it('«Salva» chiude senza nessuna richiesta', () => {
      const { onSave, onClose } = show();
      fireEvent.click(save());
      expect(onSave).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('anche con spazi attorno, e con Invio', () => {
      const { onSave, onClose } = show();
      type('  Giorno 2 ');
      fireEvent.keyDown(field(), { key: 'Enter' });
      expect(onSave).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('chiudere senza salvare', () => {
    it('la X chiude, come «Annulla», senza richieste', () => {
      const { onSave, onClose } = show();
      type('Gambe');
      fireEvent.click(closeX(dialog()));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onSave).not.toHaveBeenCalled();
    });

    it('«Annulla» chiude senza richieste', () => {
      const { onSave, onClose } = show();
      type('Gambe');
      fireEvent.click(cancel());
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onSave).not.toHaveBeenCalled();
    });

    it.each(DISMISS_GESTURES)('%s chiude senza richieste', (_route, dismiss) => {
      const { onSave, onClose } = show();
      type('Gambe');
      dismiss(dialog());
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onSave).not.toHaveBeenCalled();
    });
  });

  it('a ogni apertura il campo riparte dal nome del giorno, non da quello scritto e scartato', () => {
    const { view, onClose, onSave } = show();
    type('Scartato');
    view.rerender(<ThemeModeProvider><RenameDayDialog open={false} day={day} onClose={onClose} onSave={onSave} /></ThemeModeProvider>);
    view.rerender(<ThemeModeProvider><RenameDayDialog open day={day} onClose={onClose} onSave={onSave} /></ThemeModeProvider>);
    expect(field().value).toBe('Giorno 2');
  });

  it('con un altro giorno il campo ha il nome di quello', () => {
    const { view, onClose, onSave } = show();
    view.rerender(<ThemeModeProvider><RenameDayDialog open day={{ ...day, id: 71, name: 'Giorno 1' }} onClose={onClose} onSave={onSave} /></ThemeModeProvider>);
    expect(field().value).toBe('Giorno 1');
  });

  describe('con la richiesta in corso', () => {
    const start = async () => {
      const { onSave, end } = pending();
      const { onClose } = show({ onSave });
      type('Gambe');
      fireEvent.click(save());
      await waitFor(() => expect(cancel().disabled).toBe(true));
      return { onSave, onClose, end };
    };

    it('«Annulla» e «Salva» sono spenti (con «Salvataggio...»), il campo non si modifica e Invio non manda un\'altra richiesta', async () => {
      const { onSave } = await start();
      const saving = screen.getByRole('button', { name: 'Salvataggio...' });
      expect(saving.disabled).toBe(true);
      expect(field().readOnly).toBe(true);
      expect(document.activeElement).toBe(field());
      fireEvent.keyDown(field(), { key: 'Enter' });
      fireEvent.click(saving);
      expect(onSave).toHaveBeenCalledTimes(1);
    });

    it('la X è bloccata (aria-disabled) e non chiude', async () => {
      const { onClose } = await start();
      expectXBlocked(dialog(), onClose);
    });

    it.each(DISMISS_GESTURES)('%s non chiude; a richiesta finita («Salva» rifiutato) chiude di nuovo', async (_route, dismiss) => {
      const { onClose, end } = await start();
      dismiss(dialog());
      expect(onClose).not.toHaveBeenCalled();
      await end(false);
      await waitFor(() => expect(cancel().disabled).toBe(false));
      dismiss(dialog());
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('a risposta riuscita chiude', async () => {
      const { onClose, end } = await start();
      await end(true);
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    });
  });

  it('se il server rifiuta (onSave dà false) la finestra resta aperta con il nome scritto e i comandi tornano accesi', async () => {
    const { onClose } = show({ onSave: vi.fn().mockResolvedValue(false) });
    type('Gambe');
    fireEvent.click(save());
    await waitFor(() => expect(save().disabled).toBe(false));
    expect(cancel().disabled).toBe(false);
    expect(field().readOnly).toBe(false);
    expect(field().value).toBe('Gambe');
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog()).toBeTruthy();
  });

  // L'errore della richiesta sta dentro la finestra: con la finestra aperta il resto della pagina è nascosto ai lettori di schermo
  describe('l\'errore della richiesta', () => {
    const TEXT = 'Questa scheda ha più di 4 giorni: è in sola lettura finché non ne elimini alcuni.';
    // Una richiesta che scrive `text` con `onError` e dà false
    const refusing = (text = TEXT) => vi.fn(async (_day, _name, onError) => { onError(text); return false; });
    // La regione dell'errore, cercata dentro la finestra e senza `hidden`: quello che legge un lettore di schermo
    const region = () => within(dialog()).getByRole('alert');

    it('senza errore la regione c\'è, dentro la finestra, sotto il campo, ed è vuota', () => {
      show();
      expect(region().textContent).toBe('');
      expect(field().compareDocumentPosition(region()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('se il server rifiuta il testo si legge dentro la finestra, aperta, con il nome scritto e i comandi accesi', async () => {
      const { onClose } = show({ onSave: refusing() });
      type('Gambe');
      fireEvent.click(save());
      await waitFor(() => expect(region().textContent).toBe(TEXT));
      expect(save().disabled).toBe(false);
      expect(cancel().disabled).toBe(false);
      expect(field().readOnly).toBe(false);
      expect(field().value).toBe('Gambe');
      expect(onClose).not.toHaveBeenCalled();
    });

    it('a ogni invio l\'errore si svuota prima della richiesta, e se cade di nuovo il testo torna', async () => {
      let end;
      const onSave = vi.fn()
        .mockImplementationOnce(async (_day, _name, onError) => { onError(TEXT); return false; })
        .mockImplementationOnce((_day, _name, onError) => new Promise((resolve) => { end = () => { onError(TEXT); resolve(false); }; }));
      show({ onSave });
      type('Gambe');
      fireEvent.click(save());
      await waitFor(() => expect(region().textContent).toBe(TEXT));
      fireEvent.click(save());
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
      expect(region().textContent).toBe('');
      await act(async () => { end(); });
      expect(region().textContent).toBe(TEXT);
    });

    it('se il secondo invio riesce la regione resta vuota e la finestra si chiude', async () => {
      const onSave = vi.fn()
        .mockImplementationOnce(async (_day, _name, onError) => { onError(TEXT); return false; })
        .mockResolvedValueOnce(true);
      const { onClose } = show({ onSave });
      type('Gambe');
      fireEvent.click(save());
      await waitFor(() => expect(region().textContent).toBe(TEXT));
      fireEvent.click(save());
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(region().textContent).toBe('');
    });

    it('chiusa e riaperta la finestra non resta l\'errore di prima, nemmeno su un altro giorno', async () => {
      const { view, onClose, onSave } = show({ onSave: refusing() });
      type('Gambe');
      fireEvent.click(save());
      await waitFor(() => expect(region().textContent).toBe(TEXT));
      const rerender = (open, target) => view.rerender(<ThemeModeProvider><RenameDayDialog open={open} day={target} onClose={onClose} onSave={onSave} /></ThemeModeProvider>);
      rerender(false, day);
      rerender(true, day);
      expect(region().textContent).toBe('');
      type('Altro');
      fireEvent.click(save());
      await waitFor(() => expect(region().textContent).toBe(TEXT));
      rerender(false, day);
      rerender(true, { ...day, id: 71, name: 'Giorno 1' });
      expect(region().textContent).toBe('');
    });
  });

  it('chiusa la finestra, `onExited` parte a dissolvenza finita', async () => {
    const onExited = vi.fn();
    const { view, onClose, onSave } = show({ onExited });
    view.rerender(<ThemeModeProvider><RenameDayDialog open={false} day={day} onClose={onClose} onSave={onSave} onExited={onExited} /></ThemeModeProvider>);
    await waitFor(() => expect(onExited).toHaveBeenCalledTimes(1));
  });
});
