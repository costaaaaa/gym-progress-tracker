// Tastiera dell'iPhone: attesa della chiusura prima di aprire una finestra e campi sopra la tastiera.
// Il viewport è finto (src/test/visualViewport.js); jsdom non fa il layout, quindi le posizioni sono quelle di una scena scritta qui.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { useRef, useState } from 'react';
import { installViewport } from '../../test/visualViewport';
import { tap as fullTap, FOCUS_CASES } from '../../test/tap';
import { afterKeyboardCloses, beginScreenChange, KEYBOARD_WAIT_MS, useAfterKeyboard, useFieldsAboveKeyboard } from './useKeyboard';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); document.body.innerHTML = ''; });

const focusField = () => {
  document.body.insertAdjacentHTML('beforeend', '<input id="field">');
  const field = document.getElementById('field');
  field.focus();
  return field;
};

describe('afterKeyboardCloses', () => {
  it('senza visualViewport parte subito, e non c\'è niente da annullare', () => {
    const field = focusField();
    const run = vi.fn();
    expect(afterKeyboardCloses(run)).toBeNull();
    expect(run).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(field);
  });

  it('con la tastiera chiusa parte subito e il campo resta com\'è', () => {
    installViewport();
    const field = focusField();
    const run = vi.fn();
    expect(afterKeyboardCloses(run)).toBeNull();
    expect(run).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(field);
  });

  // Il browser sposta il fuoco già al mousedown: al click il campo non ha più il fuoco, ma la tastiera si sta ancora chiudendo
  it('tastiera aperta e fuoco già passato a un bottone: aspetta lo stesso la chiusura e il fuoco resta al bottone', () => {
    const { setKeyboard } = installViewport();
    document.body.innerHTML = '<button id="b">ok</button>';
    const button = document.getElementById('b');
    button.focus();
    setKeyboard(300);
    const run = vi.fn();
    expect(afterKeyboardCloses(run)).toBeTypeOf('function');
    expect(run).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button);
    setKeyboard(0);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('tastiera aperta e fuoco sul body: aspetta lo stesso la chiusura', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    const run = vi.fn();
    expect(afterKeyboardCloses(run)).toBeTypeOf('function');
    expect(run).not.toHaveBeenCalled();
    setKeyboard(0);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('con la pagina ingrandita a due dita (scale diverso da 1) non aspetta niente', () => {
    const { setKeyboard } = installViewport({ scale: 2 });
    focusField();
    setKeyboard(300);
    const run = vi.fn();
    expect(afterKeyboardCloses(run)).toBeNull();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('campo a fuoco e tastiera aperta: toglie il fuoco dal campo e parte solo a tastiera chiusa, una volta sola', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    const field = focusField();
    const run = vi.fn();
    expect(afterKeyboardCloses(run)).toBeTypeOf('function');
    expect(document.activeElement).not.toBe(field);
    expect(run).not.toHaveBeenCalled();
    setKeyboard(0);
    expect(run).toHaveBeenCalledTimes(1);
    setKeyboard(300);
    setKeyboard(0);
    vi.advanceTimersByTime(KEYBOARD_WAIT_MS * 2);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('un resize che lascia la tastiera aperta (cambia solo l\'altezza) non fa partire niente', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    focusField();
    const run = vi.fn();
    afterKeyboardCloses(run);
    setKeyboard(250);
    expect(run).not.toHaveBeenCalled();
  });

  it('se la tastiera non si chiude parte comunque dopo il tetto di tempo, non prima', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    focusField();
    const run = vi.fn();
    afterKeyboardCloses(run);
    vi.advanceTimersByTime(KEYBOARD_WAIT_MS - 1);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
    setKeyboard(0);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('annullata non parte mai, né al resize né al tetto di tempo', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    focusField();
    const run = vi.fn();
    afterKeyboardCloses(run)();
    setKeyboard(0);
    vi.advanceTimersByTime(KEYBOARD_WAIT_MS * 2);
    expect(run).not.toHaveBeenCalled();
  });
});

describe('useAfterKeyboard', () => {
  const log = [];
  function Buttons() {
    const afterKeyboard = useAfterKeyboard();
    return (
      <>
        <button onClick={(e) => afterKeyboard(e.currentTarget, () => log.push(`A:${document.activeElement.textContent}`))}>A</button>
        <button onClick={(e) => afterKeyboard(e.currentTarget, () => log.push(`B:${document.activeElement.textContent}`))}>B</button>
      </>
    );
  }
  const tap = (name, options) => fullTap(screen.getByRole('button', { name }), options);
  beforeEach(() => { log.length = 0; });

  it('un secondo tocco durante l\'attesa, sullo stesso bottone o su un altro, non fa niente: parte solo il primo', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    render(<Buttons />);
    focusField();
    tap('A');
    tap('A');
    tap('B');
    expect(log).toEqual([]);
    setKeyboard(0);
    expect(log).toEqual(['A:A']);
    tap('B');
    expect(log).toEqual(['A:A', 'B:B']);
  });

  it('smontato durante l\'attesa non parte niente e non restano ascoltatori né timer', () => {
    const { viewport, setKeyboard } = installViewport();
    setKeyboard(300);
    const remove = vi.spyOn(viewport, 'removeEventListener');
    const { unmount } = render(<Buttons />);
    focusField();
    tap('A');
    unmount();
    expect(remove).toHaveBeenCalledWith('resize', expect.any(Function));
    setKeyboard(0);
    vi.advanceTimersByTime(KEYBOARD_WAIT_MS * 2);
    expect(log).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('dopo uno smontaggio durante l\'attesa un altro componente può aspettare di nuovo', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    const first = render(<Buttons />);
    focusField();
    tap('A');
    first.unmount();
    render(<Buttons />);
    tap('B');
    setKeyboard(0);
    expect(log).toEqual(['B:B']);
  });

  it('senza tastiera parte subito, come prima', () => {
    installViewport();
    render(<Buttons />);
    focusField();
    tap('A');
    expect(log).toEqual(['A:A']);
  });

  // Il tocco intero, nei due casi: il fuoco passa al bottone già al mousedown (la tastiera si sta chiudendo) o resta sul campo
  // (Safari iOS può non dare il fuoco ai bottoni)
  it.each(FOCUS_CASES)('tocco intero con il fuoco %s: aspetta la tastiera chiusa e quando parte il fuoco è sul bottone toccato', (focus) => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    render(<Buttons />);
    const field = focusField();
    tap('A', { focus });
    expect(log).toEqual([]);
    expect(document.activeElement).not.toBe(field);
    setKeyboard(0);
    expect(log).toEqual(['A:A']);
  });

  // Cambio di schermata in corso (l'esercizio dopo): la finestra aspetta, anche a tastiera chiusa
  describe('con un cambio di schermata in corso', () => {
    it('a tastiera chiusa aspetta la fine del cambio, e finita parte una volta sola (anche se `end` è chiamata due volte)', () => {
      installViewport();
      render(<Buttons />);
      const end = beginScreenChange();
      tap('A');
      expect(log).toEqual([]);
      end();
      expect(log).toEqual(['A:A']);
      end();
      expect(log).toEqual(['A:A']);
    });

    it('il tetto di tempo della tastiera non apre prima della fine del cambio', () => {
      const { setKeyboard } = installViewport();
      setKeyboard(300);
      render(<Buttons />);
      focusField();
      const end = beginScreenChange();
      tap('A');
      setKeyboard(0);
      vi.advanceTimersByTime(KEYBOARD_WAIT_MS * 3);
      expect(log).toEqual([]);
      end();
      expect(log).toEqual(['A:A']);
    });

    it('tastiera ancora aperta alla fine del cambio: aspetta anche la tastiera', () => {
      const { setKeyboard } = installViewport();
      setKeyboard(300);
      render(<Buttons />);
      focusField();
      const end = beginScreenChange();
      tap('A');
      end();
      expect(log).toEqual([]);
      setKeyboard(0);
      expect(log).toEqual(['A:A']);
    });

    it('con più cambi in corso parte alla fine dell\'ultimo', () => {
      installViewport();
      render(<Buttons />);
      const first = beginScreenChange();
      const second = beginScreenChange();
      tap('A');
      first();
      expect(log).toEqual([]);
      second();
      expect(log).toEqual(['A:A']);
    });

    it('se il bottone non è più nella schermata a cambio finito non si apre niente e l\'attesa non resta appesa', () => {
      installViewport();
      let hide;
      function Vanishing() {
        const afterKeyboard = useAfterKeyboard();
        const [shown, setShown] = useState(true);
        hide = () => setShown(false);
        return shown ? <button key="v" onClick={(e) => afterKeyboard(e.currentTarget, () => log.push('V'))}>V</button> : <button key="w" onClick={(e) => afterKeyboard(e.currentTarget, () => log.push('W'))}>W</button>;
      }
      render(<Vanishing />);
      const end = beginScreenChange();
      tap('V');
      // Il bottone toccato è sostituito da un altro (schermata nuova): React lo toglie dal documento
      act(() => hide());
      end();
      expect(log).toEqual([]);
      tap('W');
      expect(log).toEqual(['W']);
    });

    it('smontato durante il cambio non parte niente e non restano ascoltatori', () => {
      installViewport();
      const { unmount } = render(<Buttons />);
      const end = beginScreenChange();
      tap('A');
      unmount();
      end();
      expect(log).toEqual([]);
    });

    it('senza `stillScreen` afterKeyboardCloses ignora i cambi (è l\'attesa del cambio stesso)', () => {
      installViewport();
      const end = beginScreenChange();
      const run = vi.fn();
      expect(afterKeyboardCloses(run)).toBeNull();
      expect(run).toHaveBeenCalledTimes(1);
      end();
    });
  });
});

// Scena: la pagina è alta 1200 px (coordinate di documento) e lo scorrimento è `scrollY`; getBoundingClientRect dà le coordinate
// rispetto al layout viewport (documento meno scrollY), come in Safari
describe('useFieldsAboveKeyboard', () => {
  let scrollY;
  let scrollBy;
  const spots = {};
  const place = (id, top, bottom) => { spots[id] = { top, bottom }; };
  const rectOf = (id) => () => ({ top: spots[id].top - scrollY, bottom: spots[id].bottom - scrollY, left: 0, right: 100, width: 100, height: spots[id].bottom - spots[id].top });

  function Scene() {
    const startRef = useRef(null);
    const endRef = useRef(null);
    const spacerRef = useFieldsAboveKeyboard(startRef, endRef);
    return (
      <>
        <div ref={startRef} data-testid="start">
          <div className="MuiFormControl-root" data-testid="weight-box"><label htmlFor="weight">Peso</label><input id="weight" /></div>
          <div className="MuiFormControl-root" data-testid="reps-box"><label htmlFor="reps">Ripetizioni</label><input id="reps" /></div>
        </div>
        <button ref={endRef}>Conferma serie</button>
        <input id="elsewhere" aria-label="altrove" />
        <div ref={spacerRef} data-testid="spacer" />
      </>
    );
  }
  const mountScene = () => {
    render(<Scene />);
    screen.getByTestId('start').getBoundingClientRect = rectOf('block-top');
    screen.getByRole('button', { name: 'Conferma serie' }).getBoundingClientRect = rectOf('block-bottom');
    screen.getByTestId('weight-box').getBoundingClientRect = rectOf('weight');
    screen.getByTestId('reps-box').getBoundingClientRect = rectOf('reps');
  };
  const focusOn = (id) => act(() => { document.getElementById(id).focus(); });
  const spacerHeight = () => screen.getByTestId('spacer').style.height;

  beforeEach(() => {
    scrollY = 0;
    // Il blocco dai campi a «Conferma serie» sta fra 500 e 760 (260 px); il peso fra 520 e 590, le ripetizioni fra 600 e 670
    place('block-top', 500, 760);
    place('block-bottom', 500, 760);
    place('weight', 520, 590);
    place('reps', 600, 670);
    scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(({ top }) => { scrollY += top; });
  });

  it('tastiera già aperta e campo a fuoco: scorre quanto serve perché il blocco stia sopra la tastiera (con 8 px di margine), con animazione', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    mountScene();
    focusOn('weight');
    // Parte visibile: da 0 a 500 (800 meno la tastiera); il fondo del blocco (760) deve stare a 492
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy).toHaveBeenCalledWith({ top: 268, behavior: 'smooth' });
  });

  it('il campo prende il fuoco a tastiera chiusa: niente subito, lo scorrimento arriva quando la tastiera si apre', () => {
    const { setKeyboard } = installViewport();
    mountScene();
    focusOn('reps');
    expect(scrollBy).not.toHaveBeenCalled();
    setKeyboard(300);
    expect(scrollBy).toHaveBeenCalledWith({ top: 268, behavior: 'smooth' });
  });

  it('passare dal peso alle ripetizioni a tastiera aperta non scorre di nuovo: il blocco è già visibile', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    mountScene();
    focusOn('weight');
    expect(scrollBy).toHaveBeenCalledTimes(1);
    focusOn('reps');
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it('se il blocco è già tutto visibile non scorre', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    place('block-top', 100, 400);
    place('block-bottom', 100, 400);
    mountScene();
    focusOn('weight');
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('se il blocco è sotto il bordo alto della parte visibile scorre all\'indietro', () => {
    const { setKeyboard } = installViewport({ offsetTop: 0 });
    setKeyboard(300);
    scrollY = 900;
    mountScene();
    focusOn('weight');
    // Il blocco sta a -400..-140 rispetto allo schermo: la cima deve tornare a 8
    expect(scrollBy).toHaveBeenCalledWith({ top: -408, behavior: 'smooth' });
  });

  it('con offsetTop il bordo della parte visibile si sposta con lei', () => {
    const { setKeyboard, set } = installViewport();
    set({ offsetTop: 100 });
    setKeyboard(300);
    mountScene();
    focusOn('weight');
    // Parte visibile da 100 a 600: il fondo deve stare a 592
    expect(scrollBy).toHaveBeenCalledWith({ top: 168, behavior: 'smooth' });
  });

  it('senza tastiera (desktop, nessun visualViewport) non scorre', () => {
    mountScene();
    focusOn('weight');
    expect(scrollBy).not.toHaveBeenCalled();
    expect(spacerHeight()).toBe('');
  });

  it('con la tastiera chiusa non scorre', () => {
    installViewport();
    mountScene();
    focusOn('weight');
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('con la pagina ingrandita a due dita (scale diverso da 1) non fa niente, nemmeno lo spazio in fondo', () => {
    const { setKeyboard } = installViewport({ scale: 2 });
    setKeyboard(300);
    mountScene();
    focusOn('weight');
    expect(scrollBy).not.toHaveBeenCalled();
    expect(spacerHeight()).toBe('');
  });

  it('un campo fuori dal blocco non fa scorrere', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    mountScene();
    focusOn('elsewhere');
    expect(scrollBy).not.toHaveBeenCalled();
  });

  // Lo scorrimento a mano è un tocco che trascina (o la rotella): quello che fa l'hook con scrollBy non manda questi eventi
  const userScrolls = () => act(() => { window.dispatchEvent(new Event('touchmove')); });

  it('chi scorre a mano con la tastiera aperta non viene riportato indietro, nemmeno da un resize piccolo; torna solo con un campo che prende il fuoco o una tastiera di altra altezza', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    mountScene();
    focusOn('weight');
    expect(scrollBy).toHaveBeenCalledTimes(1);
    userScrolls();
    scrollY = 0; // l'utente scorre su a mano
    setKeyboard(310); // la barra del browser si muove: 10 px non sono una tastiera diversa
    expect(scrollBy).toHaveBeenCalledTimes(1);
    focusOn('reps'); // un altro campo prende il fuoco: si riposiziona
    expect(scrollBy).toHaveBeenCalledTimes(2);
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 278, behavior: 'smooth' }); // la tastiera ora è alta 310
    userScrolls();
    scrollY = 0;
    setKeyboard(400); // altra tastiera (più alta)
    expect(scrollBy).toHaveBeenCalledTimes(3);
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 368, behavior: 'smooth' });
  });

  // La tastiera si apre in più passi (270, poi 300): finché l'utente non ha scorso a mano la pagina segue anche le differenze piccole
  it('tastiera che cresce di poco (270 poi 300): il fondo del blocco sta sopra il bordo della tastiera finale', () => {
    const { setKeyboard } = installViewport();
    mountScene();
    focusOn('weight');
    setKeyboard(270);
    expect(scrollY).toBe(238); // 760 - 238 = 522 = 530 - 8
    setKeyboard(300);
    expect(scrollY).toBe(268); // il fondo a 492, sopra il bordo (500) con il margine
    expect(scrollBy).toHaveBeenCalledTimes(2);
  });

  it('lo scorrimento fatto dall\'hook non vale come scorrimento a mano: la tastiera che cresce di poco riposiziona anche dopo i suoi eventi scroll', () => {
    const { setKeyboard } = installViewport();
    mountScene();
    focusOn('weight');
    setKeyboard(270);
    act(() => { window.dispatchEvent(new Event('scroll')); });
    setKeyboard(300);
    expect(scrollY).toBe(268);
  });

  it('dopo uno scorrimento a mano la tastiera che cresce di poco non riposiziona', () => {
    const { setKeyboard } = installViewport();
    mountScene();
    focusOn('weight');
    setKeyboard(270);
    userScrolls();
    setKeyboard(300);
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(spacerHeight()).toBe('300px');
  });

  it('un campo che prende il fuoco azzera lo scorrimento a mano: dopo, la tastiera che cresce di poco riposiziona di nuovo', () => {
    const { setKeyboard } = installViewport();
    mountScene();
    focusOn('weight');
    setKeyboard(270);
    userScrolls();
    focusOn('reps');
    expect(scrollBy).toHaveBeenCalledTimes(1);
    setKeyboard(300);
    expect(scrollBy).toHaveBeenCalledTimes(2);
  });

  it('pizzicare per ingrandire (scale 1,5) e tornare a 1 non toglie lo spazio in fondo e non scorre più', () => {
    const { setKeyboard, set, fire } = installViewport();
    setKeyboard(300);
    mountScene();
    focusOn('weight');
    expect(scrollBy).toHaveBeenCalledTimes(1);
    userScrolls();
    scrollY = 0;
    set({ scale: 1.5 });
    fire();
    expect(spacerHeight()).toBe('300px');
    set({ scale: 1 });
    fire();
    expect(spacerHeight()).toBe('300px');
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it('un campo che prende il fuoco con la pagina ingrandita non toglie lo spazio in fondo', () => {
    const { setKeyboard, set } = installViewport();
    setKeyboard(300);
    mountScene();
    focusOn('weight');
    set({ scale: 1.5 });
    focusOn('reps');
    expect(spacerHeight()).toBe('300px');
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it('se il blocco non ci sta scorre almeno fino al campo a fuoco con la sua etichetta', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(650); // parte visibile alta 150 px: il blocco (260) non ci sta
    mountScene();
    focusOn('reps');
    // Il riquadro delle ripetizioni (600..670) deve stare sopra 142
    expect(scrollBy).toHaveBeenCalledWith({ top: 528, behavior: 'smooth' });
    focusOn('weight');
    // Dopo il primo scorrimento (scrollY 528) il peso è a -8..62: la sua cima deve tornare a 8
    expect(scrollBy).toHaveBeenLastCalledWith({ top: -16, behavior: 'smooth' });
  });

  it('con prefers-reduced-motion scorre senza animazione', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    const original = window.matchMedia;
    window.matchMedia = (query) => ({ ...original(query), matches: query.includes('prefers-reduced-motion') });
    try {
      mountScene();
      focusOn('weight');
      expect(scrollBy).toHaveBeenCalledWith({ top: 268, behavior: 'auto' });
    } finally {
      window.matchMedia = original;
    }
  });

  it('lo spazio in fondo è alto quanto la tastiera finché è aperta e sparisce alla chiusura', () => {
    const { setKeyboard } = installViewport();
    mountScene();
    expect(spacerHeight()).toBe('');
    focusOn('weight');
    setKeyboard(300);
    expect(spacerHeight()).toBe('300px');
    setKeyboard(380);
    expect(spacerHeight()).toBe('380px');
    setKeyboard(0);
    expect(spacerHeight()).toBe('0px');
  });

  it('lo spazio c\'è prima dello scorrimento (altrimenti la pagina non avrebbe la corsa)', () => {
    const { setKeyboard } = installViewport();
    setKeyboard(300);
    mountScene();
    let heightAtScroll;
    scrollBy.mockImplementation(() => { heightAtScroll = spacerHeight(); });
    focusOn('weight');
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(heightAtScroll).toBe('300px');
  });

  it('smontato toglie gli ascoltatori', () => {
    const { viewport } = installViewport();
    const remove = vi.spyOn(viewport, 'removeEventListener');
    const { unmount } = render(<Scene />);
    unmount();
    expect(remove).toHaveBeenCalledWith('resize', expect.any(Function));
  });
});
