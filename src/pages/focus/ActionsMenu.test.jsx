// Menu «Altre azioni» del Focus con il testo al 200% (WCAG 1.4.4): le voci vanno a capo, non escono dal menu.
// jsdom non fa il layout: si controlla la struttura, la prova vera è la misura in browser
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act, cleanup, within } from '@testing-library/react';
import { GlobalStyles } from '@mui/material';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import ActionsMenu from './ActionsMenu';
import { installViewport } from '../../test/visualViewport';
import { KEYBOARD_WAIT_MS } from './useKeyboard';
import { tap, FOCUS_CASES } from '../../test/tap';
import { mediaStyle } from '../../test/mediaStyle';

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

// Il menu in tre gruppi (salti · serie fatte e strumenti · cambio e aggiunta), separati da una linea di 1 px: le linee sono `separator` dentro
// il `menu`, non contenitori, così le frecce di MUI passano da una voce all'altra senza fermarsi sulle linee
describe('tre gruppi', () => {
  const SEP = '—';
  // Il menu com'è letto in ordine: ogni voce col suo testo, ogni linea come «—»
  const layout = () => [...screen.getByRole('menu').children].map((child) => (child.getAttribute('role') === 'separator' ? SEP : child.textContent));
  const all = { canCorrect: true, canPlates: true, canPercent: true, onCorrectSet: noop, onOpenPlates: noop, onOpenPercent: noop };

  it('con tutte le voci: due linee, una dopo i salti e una prima di «Cambia»', async () => {
    await open(true, all);
    expect(layout()).toEqual([
      'Salta riscaldamento', 'Salta esercizio', SEP, 'Correggi una serie', 'Dischi', 'Percentuali', SEP, 'Cambia esercizio', 'Aggiungi esercizio',
    ]);
  });

  it('il secondo gruppo vuoto (nessuna serie, dischi spenti, nessun 1RM) non lascia una linea in più', async () => {
    await open(true);
    expect(layout()).toEqual(['Salta riscaldamento', 'Salta esercizio', SEP, 'Cambia esercizio', 'Aggiungi esercizio']);
  });

  it('basta una voce nel secondo gruppo per avere le due linee', async () => {
    await open(true, { canPercent: true, onOpenPercent: noop });
    expect(layout()).toEqual(['Salta riscaldamento', 'Salta esercizio', SEP, 'Percentuali', SEP, 'Cambia esercizio', 'Aggiungi esercizio']);
  });

  it('la linea è di 1 px nel colore del bordo del tema, e non si può raggiungere con il fuoco', async () => {
    await open(true);
    const line = screen.getByRole('separator');
    const style = getComputedStyle(line);
    expect(style.borderBottomColor).toBe('rgb(236, 236, 234)');
    expect(style.borderBottomStyle).toBe('solid');
    expect(['1px', 'thin']).toContain(style.borderBottomWidth);
    expect(line.hasAttribute('tabindex')).toBe(false);
  });

  it('le voci sono figlie dirette del menu: nessun contenitore di gruppo fra il menu e le voci', async () => {
    await open(true, all);
    const menu = screen.getByRole('menu');
    for (const item of screen.getAllByRole('menuitem')) expect(item.parentElement).toBe(menu);
    expect(within(menu).queryAllByRole('group')).toEqual([]);
  });

  // MUI sposta il fuoco con le frecce sulle voci con `tabindex`: una linea in mezzo non deve fermarlo né farlo saltare
  const focusedName = () => document.activeElement.textContent;
  const press = (key) => act(() => { fireEvent.keyDown(document.activeElement, { key }); });

  it('freccia giù passa per tutte le voci, anche oltre le linee, e riparte dalla prima', async () => {
    await open(true, all);
    const visited = [focusedName()];
    for (let i = 0; i < 8; i += 1) { press('ArrowDown'); visited.push(focusedName()); }
    expect(visited).toEqual([
      'Salta riscaldamento', 'Salta esercizio', 'Correggi una serie', 'Dischi', 'Percentuali', 'Cambia esercizio', 'Aggiungi esercizio', 'Salta riscaldamento', 'Salta esercizio',
    ]);
  });

  it('freccia su fa il giro al contrario, dall\'ultima alla prima', async () => {
    await open(true, all);
    const visited = [];
    for (let i = 0; i < 8; i += 1) { press('ArrowUp'); visited.push(focusedName()); }
    expect(visited).toEqual([
      'Aggiungi esercizio', 'Cambia esercizio', 'Percentuali', 'Dischi', 'Correggi una serie', 'Salta esercizio', 'Salta riscaldamento', 'Aggiungi esercizio',
    ]);
  });

  it('«Cambia» non disponibile si raggiunge con le frecce e il fuoco non salta sulla linea prima di lei', async () => {
    await open(true, { canSwap: false });
    press('ArrowDown');
    press('ArrowDown');
    expect(focusedName()).toContain('Cambia esercizio');
    expect(document.activeElement.getAttribute('role')).toBe('menuitem');
    press('ArrowUp');
    expect(focusedName()).toBe('Salta esercizio');
  });
});

describe('righe e icone', () => {
  // jsdom non valuta le media query: la regola `xs` (min-width: 0) è quella che a ogni larghezza, dal telefono al tablet, batte il `min-height: auto` che MUI rimette da 600 px
  it('ogni voce è alta almeno 48 px a ogni larghezza', async () => {
    await open(true, { canCorrect: true, canPlates: true, canPercent: true, onCorrectSet: noop, onOpenPlates: noop, onOpenPercent: noop });
    const items = screen.getAllByRole('menuitem');
    expect(items).toHaveLength(7);
    for (const item of items) expect(mediaStyle(item, 0)['min-height']).toBe('48px');
  });

  it('le icone sono a 22 px nel colore secondario, i testi nel colore del testo', async () => {
    await open(true, { canCorrect: true, canPlates: true, canPercent: true, onCorrectSet: noop, onOpenPlates: noop, onOpenPercent: noop });
    const items = screen.getAllByRole('menuitem');
    for (const item of items) {
      const icon = item.querySelector('svg');
      expect(getComputedStyle(icon).fontSize).toBe('22px');
      expect(getComputedStyle(icon).color).toBe('rgb(107, 102, 99)');
      expect(getComputedStyle(item).color).toBe('rgb(26, 24, 22)');
    }
  });

  it('«Salta esercizio» ha un\'icona diversa da «Salta serie»; «Salta riscaldamento» tiene quella di «Salta serie»', async () => {
    const iconOf = (name) => screen.getByRole('menuitem', { name }).querySelector('svg').getAttribute('data-testid');
    await open(true, { currentSlot: { isWarmup: true, workingIndex: 1 } });
    expect(iconOf('Salta riscaldamento')).toBe('SkipNextIcon');
    expect(iconOf('Salta serie')).toBe('SkipNextIcon');
    expect(iconOf('Salta esercizio')).toBe('FastForwardIcon');
  });
});

// Con la serie fatta «Cambia» non si può più usare. Senza Plus nessuna delle due si può usare comunque: la scritta «Plus» dice tutto
describe('«Cambia esercizio» dopo la prima serie', () => {
  const REASON = 'Solo prima della prima serie';
  const itemOf = (name) => screen.getByRole('menuitem', { name: new RegExp(`^${name}`) });
  const show = ({ canEditSession = true, ...extra } = {}) => open(canEditSession, extra);

  it('senza Plus, anche con una serie fatta, «Cambia» e «Aggiungi» hanno lo stesso aspetto: testo pieno e «Plus», nessun motivo', async () => {
    await show({ canEditSession: false, canSwap: false });
    const swap = itemOf('Cambia esercizio');
    const add = itemOf('Aggiungi esercizio');
    const look = (item) => [...item.querySelectorAll('*')].map((el) => [el.tagName, getComputedStyle(el).opacity, getComputedStyle(el).color]);
    expect(look(swap)).toEqual(look(add));
    expect(getComputedStyle(swap.querySelector('span')).color).toBe('rgb(26, 24, 22)');
    for (const item of [swap, add]) {
      expect(within(item).getByText('Plus')).toBeTruthy();
      expect(item.hasAttribute('aria-disabled')).toBe(false);
    }
    expect(screen.queryByText(REASON)).toBeNull();
    for (const el of swap.querySelectorAll('*')) expect(['', '1']).toContain(getComputedStyle(el).opacity);
  });

  it('con Plus e una serie fatta: testo secondario senza opacità, motivo sotto a 0.8125rem, resta aria-disabled', async () => {
    await show({ canSwap: false });
    const swap = itemOf('Cambia esercizio');
    expect(swap.getAttribute('aria-disabled')).toBe('true');
    const label = within(swap).getByText('Cambia esercizio');
    expect(getComputedStyle(label).color).toBe('rgb(107, 102, 99)');
    const reason = within(swap).getByText(REASON);
    // 0.8125rem: jsdom lo legge già in pixel (13)
    expect(getComputedStyle(reason).fontSize).toBe('13px');
    expect(getComputedStyle(reason).color).toBe('rgb(107, 102, 99)');
    expect(getComputedStyle(reason).display).toBe('block');
    for (const el of [swap, ...swap.querySelectorAll('*')]) expect(['', '1']).toContain(getComputedStyle(el).opacity);
    // «Aggiungi» accanto resta a testo pieno
    expect(getComputedStyle(within(itemOf('Aggiungi esercizio')).getByText('Aggiungi esercizio')).color).toBe('rgb(26, 24, 22)');
  });

  it('il motivo fa parte del nome della voce, così lo legge anche chi non lo vede', async () => {
    await show({ canSwap: false });
    expect(screen.getByRole('menuitem', { name: `Cambia esercizio ${REASON}` })).toBeTruthy();
  });

  it('il colore secondario vince sul colore imposto da `.MuiMenuItem-root` nella pagina del Focus', async () => {
    await i18n.changeLanguage('it');
    render(
      <ThemeModeProvider>
        <GlobalStyles styles={{ '.MuiMenuItem-root': { color: 'rgb(26, 24, 22) !important' } }} />
        <ActionsMenu currentSlot={{ isWarmup: true, workingIndex: 0 }} canEditSession canSwap={false} onSkipWarmup={noop} onSkipSet={noop} onSkipExercise={noop} onOpenPicker={noop} />
      </ThemeModeProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Altre azioni' }));
    expect(getComputedStyle(within(itemOf('Cambia esercizio')).getByText('Cambia esercizio')).color).toBe('rgb(107, 102, 99)');
  });

  it('toccarla fa partire lo stesso `onOpenPicker(\'swap\')`: è la pagina a dire perché non si può', async () => {
    const onOpenPicker = vi.fn();
    await show({ canSwap: false, onOpenPicker });
    fireEvent.click(itemOf('Cambia esercizio'));
    await waitFor(() => expect(onOpenPicker).toHaveBeenCalledWith('swap'));
  });

  it('prima della prima serie, con Plus: niente motivo, testo pieno, voce attiva', async () => {
    await show({ canSwap: true });
    const swap = itemOf('Cambia esercizio');
    expect(screen.queryByText(REASON)).toBeNull();
    expect(swap.hasAttribute('aria-disabled')).toBe(false);
    expect(getComputedStyle(within(swap).getByText('Cambia esercizio')).color).toBe('rgb(26, 24, 22)');
  });

  it('in inglese il motivo è «Only before the first set»', async () => {
    await i18n.changeLanguage('en');
    render(
      <ThemeModeProvider>
        <ActionsMenu currentSlot={{ isWarmup: true, workingIndex: 0 }} canEditSession canSwap={false} onSkipWarmup={noop} onSkipSet={noop} onSkipExercise={noop} onOpenPicker={noop} />
      </ThemeModeProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menuitem', { name: 'Swap exercise Only before the first set' })).toBeTruthy();
    await i18n.changeLanguage('it');
  });
});

// Con il fuoco da tastiera la riga prende un fondo: il testo secondario («Cambia» spenta, il suo motivo, «Plus») ci deve stare a 4,5 : 1
describe('riga a fuoco da tastiera', () => {
  const channels = (color) => color.match(/[\d.]+/g).map(Number);
  const luminance = ([r, g, b]) => {
    const f = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  // Il fondo vero della riga: il suo colore (con trasparenza) steso sul fondo del menu
  const rowBackground = (row) => {
    const paper = channels(getComputedStyle(row.closest('.MuiPaper-root')).backgroundColor);
    const [r, g, b, a = 1] = channels(getComputedStyle(row).backgroundColor);
    return [r, g, b].map((v, i) => v * a + paper[i] * (1 - a));
  };
  const ratio = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const contrast = (text, background) => ratio(channels(text), background);
  // Il fuoco da tastiera: MUI mette `Mui-focusVisible` sulla voce quando il browser dice `:focus-visible`, e jsdom non lo dice mai.
  // La classe si mette a mano, la regola con il fondo è quella vera
  const focusByKey = (name) => {
    const row = screen.getByRole('menuitem', { name });
    act(() => { row.focus(); row.classList.add('Mui-focusVisible'); });
    return row;
  };

  describe.each(['light', 'dark'])('tema %s', (mode) => {
    const show = async (canEditSession) => {
      localStorage.setItem('themeMode', mode);
      await open(canEditSession, { canSwap: false });
    };

    it('con Plus: «Cambia» spenta e il suo motivo restano a 4,5 : 1 sul fondo della riga a fuoco', async () => {
      await show(true);
      const row = focusByKey(/^Cambia esercizio/);
      const background = rowBackground(row);
      const label = within(row).getByText('Cambia esercizio');
      expect(contrast(getComputedStyle(label).color, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(getComputedStyle(within(row).getByText('Solo prima della prima serie')).color, background)).toBeGreaterThanOrEqual(4.5);
    });

    it('senza Plus: la scritta «Plus» e le icone restano leggibili sul fondo della riga a fuoco', async () => {
      await show(false);
      const row = focusByKey(/^Cambia esercizio/);
      const background = rowBackground(row);
      expect(contrast(getComputedStyle(within(row).getByText('Plus')).color, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(getComputedStyle(row.querySelector('svg')).color, background)).toBeGreaterThanOrEqual(4.5);
    });

    // Il contorno del fuoco (`:focus-visible`) jsdom non lo valuta: lo misura Playwright. Qui si controlla che il fondo, più chiaro di prima, si veda ancora
    it('la riga a fuoco ha un fondo che si vede (almeno 1,1 : 1) rispetto a quella a riposo', async () => {
      await show(true);
      const restBackground = rowBackground(screen.getByRole('menuitem', { name: 'Aggiungi esercizio' }));
      const row = focusByKey(/^Cambia esercizio/);
      expect(ratio(rowBackground(row), restBackground)).toBeGreaterThanOrEqual(1.1);
    });
  });
});
