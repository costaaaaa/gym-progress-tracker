import { describe, it, expect, afterEach, vi } from 'vitest';
import { focusedElement, focusTitle, isKeyboardFocus, isTextField, leaveTextField } from './focus';

afterEach(() => { document.body.innerHTML = ''; });

describe('focusedElement', () => {
  it('nessun elemento ha il fuoco (sta sul body): null', () => {
    document.body.innerHTML = '<button>ok</button>';
    expect(document.activeElement).toBe(document.body);
    expect(focusedElement()).toBeNull();
  });

  it('un elemento ha il fuoco: è quello', () => {
    document.body.innerHTML = '<button id="b">ok</button>';
    const button = document.getElementById('b');
    button.focus();
    expect(focusedElement()).toBe(button);
  });
});

describe('isKeyboardFocus', () => {
  it('senza elemento: sì (il caso prudente)', () => {
    expect(isKeyboardFocus(null)).toBe(true);
  });

  it('se il browser non conosce :focus-visible: sì', () => {
    expect(isKeyboardFocus({ matches: () => { throw new SyntaxError('selettore'); } })).toBe(true);
  });

  it('risponde quello che dice :focus-visible', () => {
    expect(isKeyboardFocus({ matches: (q) => q === ':focus-visible' })).toBe(true);
    expect(isKeyboardFocus({ matches: () => false })).toBe(false);
  });
});

describe('isTextField', () => {
  it('campi di testo sì; bottoni, titoli e niente no', () => {
    document.body.innerHTML = '<input id="i"><textarea id="t"></textarea><button id="b"></button><h1 id="h"></h1>';
    expect(isTextField(document.getElementById('i'))).toBe(true);
    expect(isTextField(document.getElementById('t'))).toBe(true);
    expect(isTextField(document.getElementById('b'))).toBe(false);
    expect(isTextField(document.getElementById('h'))).toBe(false);
    expect(isTextField(null)).toBe(false);
  });
});

describe('leaveTextField', () => {
  it('con il fuoco in un campo lo dà al titolo della pagina e riporta la pagina in cima (lo spazio della tastiera sparisce, la pagina resterebbe in fondo)', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo');
    document.body.innerHTML = '<main><h1 tabindex="-1">Titolo</h1><input id="i"></main>';
    document.getElementById('i').focus();
    leaveTextField();
    expect(document.activeElement).toBe(document.querySelector('h1'));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    scrollTo.mockRestore();
  });

  it('senza titolo toglie il fuoco dal campo', () => {
    document.body.innerHTML = '<input id="i">';
    document.getElementById('i').focus();
    leaveTextField();
    expect(document.activeElement).toBe(document.body);
  });

  it('con il fuoco su un bottone, o su niente, non cambia niente', () => {
    document.body.innerHTML = '<main><h1 tabindex="-1">Titolo</h1><button id="b">ok</button></main>';
    leaveTextField();
    expect(document.activeElement).toBe(document.body);
    document.getElementById('b').focus();
    const scrollTo = vi.spyOn(window, 'scrollTo');
    leaveTextField();
    expect(document.activeElement).toBe(document.getElementById('b'));
    expect(scrollTo).not.toHaveBeenCalled();
    scrollTo.mockRestore();
  });
});

describe('focusTitle', () => {
  const page = '<main><h1 tabindex="-1">Titolo</h1><input id="i"><button id="b">ok</button></main>';

  it.each([['un campo', 'i'], ['un bottone', 'b'], ['niente (il body)', null]])('con il fuoco su %s lo dà al titolo e riporta la pagina in cima', (_name, id) => {
    const scrollTo = vi.spyOn(window, 'scrollTo');
    document.body.innerHTML = page;
    if (id) document.getElementById(id).focus();
    focusTitle();
    expect(document.activeElement).toBe(document.querySelector('h1'));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    scrollTo.mockRestore();
  });

  it('senza titolo toglie il fuoco da un campo e riporta comunque la pagina in cima', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo');
    document.body.innerHTML = '<input id="i">';
    document.getElementById('i').focus();
    focusTitle();
    expect(document.activeElement).toBe(document.body);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    scrollTo.mockRestore();
  });
});
