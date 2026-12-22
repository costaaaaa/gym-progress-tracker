// Menu «Altre azioni» del Focus con il testo al 200% (WCAG 1.4.4): le voci vanno a capo, non escono dal menu.
// jsdom non fa il layout: si controlla la struttura, la prova vera è la misura in browser
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import ActionsMenu from './ActionsMenu';
import { installViewport } from '../../test/visualViewport';
import { KEYBOARD_WAIT_MS } from './useKeyboard';
import { tap, FOCUS_CASES } from '../../test/tap';

const noop = () => {};
const open = async (canEditSession, extra = {}) => {
  await i18n.changeLanguage('it');
  render(
    <ThemeModeProvider>
      <ActionsMenu currentSlot={{ isWarmup: true, workingIndex: 0 }} canEditSession={canEditSession} canSwap
        onSkipWarmup={noop} onSkipSet={noop} onSkipExercise={noop} onOpenPicker={noop} {...extra} />
    </ThemeModeProvider>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Altre azioni' }));
};

describe('testo al 200%', () => {
  it('le voci del menu possono andare a capo (di base il testo di MUI non va a capo)', async () => {
    await open(true);
    for (const name of ['Salta riscaldamento', 'Salta esercizio', 'Cambia esercizio', 'Aggiungi esercizio']) {
      const style = getComputedStyle(screen.getByRole('menuitem', { name }));
      expect(style.whiteSpace).toBe('normal');
      // «riscaldamento» al 200% è più largo del menu: la parola si spezza
      expect(style.overflowWrap).toBe('anywhere');
    }
  });

  it('con la scritta «Plus» il nome della voce può restringersi e «Plus» resta intero', async () => {
    await open(false);
    const item = screen.getByRole('menuitem', { name: 'Cambia esercizio (Plus)' });
    const label = screen.getByText('Cambia esercizio');
    expect(getComputedStyle(label).minWidth).toBe('0px');
    const tag = screen.getAllByText('Plus')[0];
    expect(item.contains(tag)).toBe(true);
    expect(getComputedStyle(tag).flexShrink).toBe('0');
  });
});

describe('voce «Dischi»', () => {
  it('senza calcolatore (canPlates falso) la voce non c\'è', async () => {
    await open(true, { onOpenPlates: noop });
    expect(screen.queryByRole('menuitem', { name: 'Dischi' })).toBeNull();
  });

  it('con il calcolatore sta dopo «Salta…» e «Correggi», prima di «Cambia» e «Aggiungi»', async () => {
    await open(true, { canPlates: true, canCorrect: true, onCorrectSet: noop, onOpenPlates: noop });
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Salta riscaldamento', 'Salta esercizio', 'Correggi una serie', 'Dischi', 'Cambia esercizio', 'Aggiungi esercizio',
    ]);
  });

  it('la finestra si apre a menu chiuso: la voce chiama `onOpenPlates` solo dopo la chiusura del menu', async () => {
    const onOpenPlates = vi.fn();
    await open(true, { canPlates: true, onOpenPlates });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Dischi' }));
    expect(onOpenPlates).not.toHaveBeenCalled();
    await waitFor(() => expect(onOpenPlates).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  it('in inglese si chiama «Plates»', async () => {
    await i18n.changeLanguage('en');
    render(
      <ThemeModeProvider>
        <ActionsMenu currentSlot={{ isWarmup: false, workingIndex: 1 }} canEditSession canSwap canPlates onOpenPlates={noop}
          onSkipWarmup={noop} onSkipSet={noop} onSkipExercise={noop} onOpenPicker={noop} />
      </ThemeModeProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menuitem', { name: 'Plates' })).toBeTruthy();
    await i18n.changeLanguage('it');
  });
});

describe('voce «Percentuali»', () => {
  it('senza un 1RM dalle sessioni passate (canPercent falso) la voce non c\'è', async () => {
    await open(true, { canPlates: true, onOpenPlates: noop, onOpenPercent: noop });
    expect(screen.queryByRole('menuitem', { name: 'Percentuali' })).toBeNull();
  });

  it('sta subito dopo «Dischi», e senza «Dischi» dopo «Correggi»; non dipende dal calcolatore', async () => {
    await open(true, { canPlates: true, canPercent: true, canCorrect: true, onCorrectSet: noop, onOpenPlates: noop, onOpenPercent: noop });
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Salta riscaldamento', 'Salta esercizio', 'Correggi una serie', 'Dischi', 'Percentuali', 'Cambia esercizio', 'Aggiungi esercizio',
    ]);
  });

  it('senza «Dischi» c\'è lo stesso', async () => {
    await open(true, { canPercent: true, onOpenPercent: noop });
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Salta riscaldamento', 'Salta esercizio', 'Percentuali', 'Cambia esercizio', 'Aggiungi esercizio',
    ]);
  });

  it('la finestra si apre a menu chiuso: la voce chiama `onOpenPercent` solo dopo la chiusura del menu', async () => {
    const onOpenPercent = vi.fn();
    await open(true, { canPercent: true, onOpenPercent });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Percentuali' }));
    expect(onOpenPercent).not.toHaveBeenCalled();
    await waitFor(() => expect(onOpenPercent).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  it('in inglese si chiama «Percentages»', async () => {
    await i18n.changeLanguage('en');
    render(
      <ThemeModeProvider>
        <ActionsMenu currentSlot={{ isWarmup: false, workingIndex: 1 }} canEditSession canSwap canPercent onOpenPercent={noop}
          onSkipWarmup={noop} onSkipSet={noop} onSkipExercise={noop} onOpenPicker={noop} />
      </ThemeModeProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menuitem', { name: 'Percentages' })).toBeTruthy();
    await i18n.changeLanguage('it');
  });
});

describe('apertura con la tastiera dell\'iPhone aperta', () => {
  const renderMenu = async (props = {}) => {
    await i18n.changeLanguage('it');
    render(
      <ThemeModeProvider>
        <input aria-label="Peso" />
        <ActionsMenu currentSlot={{ isWarmup: false, workingIndex: 1 }} canEditSession canSwap
          onSkipWarmup={noop} onSkipSet={noop} onSkipExercise={noop} onOpenPicker={noop} {...props} />
      </ThemeModeProvider>
    );
  };
  const tapMore = (options) => tap(screen.getByRole('button', { name: 'Altre azioni' }), options);
  const textFieldFocused = () => ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName);

  // Il tocco intero, nei due casi: il fuoco passa a «⋯» già al mousedown (la tastiera si chiude) o resta sul campo (Safari iOS)
  it.each(FOCUS_CASES)('tocco con il fuoco %s e la tastiera aperta: il menu non si apre finché la tastiera non è chiusa; poi si apre senza campi a fuoco', async (focus) => {
    const { setKeyboard } = installViewport();
    await renderMenu();
    setKeyboard(300);
    screen.getByLabelText('Peso').focus();
    tapMore({ focus });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(textFieldFocused()).toBe(false);
    setKeyboard(0);
    expect(screen.getByRole('menu')).toBeTruthy();
    expect(textFieldFocused()).toBe(false);
  });

  it.each(FOCUS_CASES)('tocco con il fuoco %s: il fuoco torna su «⋯» alla chiusura, come senza tastiera', async (focus) => {
    const { setKeyboard } = installViewport();
    await renderMenu();
    setKeyboard(300);
    screen.getByLabelText('Peso').focus();
    tapMore({ focus });
    setKeyboard(0);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Altre azioni' }));
  });

  it('se la tastiera non si chiude, il menu si apre dopo il tetto di tempo', async () => {
    vi.useFakeTimers();
    try {
      const { setKeyboard } = installViewport();
      await renderMenu();
      setKeyboard(300);
      screen.getByLabelText('Peso').focus();
      tapMore();
      act(() => { vi.advanceTimersByTime(KEYBOARD_WAIT_MS - 1); });
      expect(screen.queryByRole('menu')).toBeNull();
      act(() => { vi.advanceTimersByTime(1); });
      expect(screen.getByRole('menu')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('un secondo tocco durante l\'attesa non fa danni: il menu si apre una volta sola e resta aperto', async () => {
    const { setKeyboard } = installViewport();
    await renderMenu();
    setKeyboard(300);
    screen.getByLabelText('Peso').focus();
    tapMore();
    tapMore();
    setKeyboard(0);
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Altre azioni', hidden: true }).getAttribute('aria-expanded')).toBe('true');
  });

  it('smontato durante l\'attesa non succede niente (nessun errore, nessun menu)', async () => {
    const { setKeyboard } = installViewport();
    await renderMenu();
    setKeyboard(300);
    screen.getByLabelText('Peso').focus();
    tapMore();
    cleanup();
    setKeyboard(0);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('tastiera chiusa: si apre subito, con o senza un campo a fuoco', async () => {
    const { setKeyboard } = installViewport();
    await renderMenu();
    screen.getByLabelText('Peso').focus();
    tapMore({ focus: 'field' });
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    setKeyboard(0);
    tapMore();
    expect(screen.getByRole('menu')).toBeTruthy();
  });

  it('tastiera aperta senza campo a fuoco (il tocco ha messo il fuoco sul body): aspetta lo stesso la chiusura', async () => {
    const { setKeyboard } = installViewport();
    await renderMenu();
    setKeyboard(300);
    tapMore({ focus: 'body' });
    expect(screen.queryByRole('menu')).toBeNull();
    setKeyboard(0);
    expect(screen.getByRole('menu')).toBeTruthy();
  });
});

// jsdom non fa il layout: la durata della Grow è sempre 0 ms, quindi che il menu non si animi si prova solo in browser (Playwright, WebKit)
describe('apertura senza animazione', () => {
  it('chiuso con una voce che apre una finestra, `onExited` parte lo stesso e la finestra si apre una volta', async () => {
    const onOpenPlates = vi.fn();
    await open(true, { canPlates: true, onOpenPlates });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Dischi' }));
    await waitFor(() => expect(onOpenPlates).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    expect(onOpenPlates).toHaveBeenCalledTimes(1);
  });
});
