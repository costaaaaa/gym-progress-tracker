// L'errore di lettura comune alle pagine: testo, «Riprova» che chiama il comando, area da 44px; il fuoco dopo «Riprova» resta nel contenuto.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import LoadError from './LoadError';
import { expectActionWrapsBelowText } from '../test/alertAction';

describe('LoadError', () => {
  it('mostra il testo come avviso d\'errore con «Riprova», che chiama il comando', () => {
    const onRetry = vi.fn();
    render(<LoadError message="Non riesco a leggere i dati" onRetry={onRetry} />);
    expect(screen.getByRole('alert').textContent).toBe('Non riesco a leggere i datiRiprova');
    const retry = screen.getByRole('button', { name: 'Riprova' });
    expect(getComputedStyle(retry).minHeight).toBe('44px');
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('se lo spazio non basta «Riprova» scende sotto il testo, che prende tutta la larghezza (#279)', () => {
    render(<LoadError message="Non riesco a leggere i dati" onRetry={() => {}} />);
    expectActionWrapsBelowText(screen.getByRole('alert'));
  });

  // «Riprova» sparisce durante la rilettura: senza uno spostamento il fuoco da tastiera finirebbe sul <body>
  describe('fuoco dopo «Riprova»', () => {
    const retryButton = () => screen.getByRole('button', { name: 'Riprova' });

    it('passa al contenitore con tabindex="-1", e onRetry parte una volta', () => {
      const onRetry = vi.fn();
      render(<div data-testid="box" tabIndex={-1}><LoadError message="x" onRetry={onRetry} /></div>);
      retryButton().focus();
      fireEvent.click(retryButton());
      expect(document.activeElement).toBe(screen.getByTestId('box'));
      expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('con due contenitori annidati vince il più vicino', () => {
      render(
        <div data-testid="outer" tabIndex={-1}>
          <div data-testid="inner" tabIndex={-1}><LoadError message="x" onRetry={() => {}} /></div>
        </div>,
      );
      retryButton().focus();
      fireEvent.click(retryButton());
      expect(document.activeElement).toBe(screen.getByTestId('inner'));
    });

    it('il fuoco è già spostato quando onRetry viene chiamato', () => {
      let focusedAtRetry;
      const onRetry = vi.fn(() => { focusedAtRetry = document.activeElement; });
      render(<div data-testid="box" tabIndex={-1}><LoadError message="x" onRetry={onRetry} /></div>);
      retryButton().focus();
      fireEvent.click(retryButton());
      expect(focusedAtRetry).toBe(screen.getByTestId('box'));
    });

    it('senza contenitore con tabindex="-1" onRetry parte lo stesso, senza errori', () => {
      const onRetry = vi.fn();
      render(<div tabIndex={0}><LoadError message="x" onRetry={onRetry} /></div>);
      retryButton().focus();
      expect(() => fireEvent.click(retryButton())).not.toThrow();
      expect(onRetry).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(retryButton());
    });

    it('la pagina non salta: il fuoco si sposta con preventScroll', () => {
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');
      try {
        render(<div data-testid="box" tabIndex={-1}><LoadError message="x" onRetry={() => {}} /></div>);
        retryButton().focus();
        focus.mockClear();
        fireEvent.click(retryButton());
        expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      } finally {
        focus.mockRestore();
      }
    });
  });
});
