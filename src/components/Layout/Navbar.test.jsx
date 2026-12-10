// Barra in alto vista dall'utente: il link alla home porta il marchio LiftIndex, il nome accessibile è uno solo.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, cleanup, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Navbar from './Navbar';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { mediaStyle } from '../../test/mediaStyle';
import { isInlineContainer, containerRulesOf, descendantRulesOf, ownRulesOf, baseRulesOf } from '../../test/containerCss';
import i18n from '../../i18n';
import { DRAFT_STORAGE_KEY } from '../../utils/focusDraft';
import { registerCenterAction } from '../../hooks/useCenterActions';
import DirectionsRunIcon from '@mui/icons-material/DirectionsRun';

const realMatchMedia = window.matchMedia;

const auth = vi.hoisted(() => ({ value: { user: null, isLoggedIn: false, loading: false } }));
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => auth.value,
}));

describe('barra in alto', () => {
  it('il link alla home mostra il marchio LiftIndex, non il manubrio', () => {
    render(<MemoryRouter><ThemeModeProvider><Navbar /></ThemeModeProvider></MemoryRouter>);
    const homeLink = screen.getByRole('link', { name: 'LiftIndex' });
    expect(homeLink.getAttribute('href')).toBe('/');
    expect(within(homeLink).getByTestId('logo-mark')).toBeTruthy();
    expect(within(homeLink).queryByTestId('FitnessCenterIcon')).toBeNull();
  });
});

// Voce attiva della navigazione desktop: il rosso è un testo, in scuro dev'essere quello chiaro (4.5 : 1 su #141416)
describe('barra in alto: voce attiva', () => {
  afterEach(() => {
    auth.value = { user: null, isLoggedIn: false, loading: false };
  });
  const activeColor = (mode) => {
    localStorage.setItem('themeMode', mode);
    auth.value = { user: { username: 'atleta_demo' }, isLoggedIn: true, loading: false };
    render(<MemoryRouter initialEntries={['/']}><ThemeModeProvider><Navbar /></ThemeModeProvider></MemoryRouter>);
    return getComputedStyle(screen.getByRole('link', { name: 'Home' })).color;
  };

  it('in chiaro è il rosso del marchio', () => {
    expect(activeColor('light')).toBe('rgb(213, 0, 0)');
  });

  it('in scuro è il rosso chiaro', () => {
    expect(activeColor('dark')).toBe('rgb(255, 82, 82)');
  });
});

// Reflow a 320 px (1.4.10): sui telefoni i bottoni di accesso si stringono, sotto 360 px resta il marchio senza la scritta.
// jsdom non valuta le media query: si leggono le regole che gli elementi ricevono sotto quelle larghezze.
describe('barra in alto: schermi stretti', () => {
  afterEach(() => {
    auth.value = { user: null, isLoggedIn: false, loading: false };
  });
  const mount = () => render(<MemoryRouter><ThemeModeProvider><Navbar /></ThemeModeProvider></MemoryRouter>);

  it('sui telefoni i bottoni Accedi e Registrati hanno meno spazio ai lati, da 600 px come prima', () => {
    mount();
    for (const name of ['Accedi', 'Registrati']) {
      const link = screen.getByRole('link', { name });
      expect(mediaStyle(link, 0)['padding-left']).toBe('8px');
      expect(mediaStyle(link, 0)['padding-right']).toBe('8px');
      expect(mediaStyle(link, 600)['padding-left']).toBe('18px');
      expect(mediaStyle(link, 600)['padding-right']).toBe('18px');
    }
  });

  it('sui telefoni Accedi e Registrati stanno più vicini, da 600 px come prima', () => {
    mount();
    const buttons = screen.getByRole('link', { name: 'Accedi' }).parentElement;
    expect(mediaStyle(buttons, 0).gap).toBe('4px');
    expect(mediaStyle(buttons, 600).gap).toBe('12px');
  });

  it('per chi è loggato tema e avatar restano a 12 px anche sui telefoni', () => {
    auth.value = { user: { username: 'atleta_demo' }, isLoggedIn: true, loading: false };
    mount();
    const group = screen.getByRole('link', { name: 'Account' }).parentElement;
    expect(mediaStyle(group).gap).toBe('12px');
  });

  it('sotto 360 px la scritta LiftIndex resta solo per chi usa lo screen reader, il nome del link non cambia', () => {
    mount();
    const style = mediaStyle(screen.getByText('LiftIndex'), 359.95, 'max');
    expect(style.position).toBe('absolute');
    expect(style.width).toBe('1px');
    expect(style.height).toBe('1px');
    expect(style.overflow).toBe('hidden');
    expect(screen.getByRole('link', { name: 'LiftIndex' })).toBeTruthy();
  });

  it('se i controlli non stanno accanto al marchio (spaziatura del testo) vanno a capo invece di uscire dallo schermo', () => {
    mount();
    const group = screen.getByRole('link', { name: 'Accedi' }).parentElement.parentElement;
    const toolbar = group.parentElement;
    expect(mediaStyle(toolbar)['flex-wrap']).toBe('wrap');
    expect(mediaStyle(toolbar, 0).display).toBe('flex');
    expect(mediaStyle(toolbar, 600).display).toBe('grid');
    expect(mediaStyle(toolbar, 600)['grid-template-columns']).toBe('minmax(0, 1fr) auto');
    expect(mediaStyle(toolbar, 900)['grid-template-columns']).toBe('minmax(0, 1fr) auto minmax(0, 1fr)');
    expect(mediaStyle(group, 0)['margin-left']).toBe('auto');
    expect(mediaStyle(group, 600)['margin-left']).toBe('0px');
  });
});

// Testo al 200% (WCAG 1.4.4): tema, Accedi e Registrati non stanno in una riga da 320 px, vanno a capo, allineati a destra
describe('barra in alto: testo ingrandito', () => {
  it('i controlli e i bottoni di accesso vanno a capo invece di uscire dalla barra', () => {
    render(<MemoryRouter><ThemeModeProvider><Navbar /></ThemeModeProvider></MemoryRouter>);
    const buttons = screen.getByRole('link', { name: 'Accedi' }).parentElement;
    const group = buttons.parentElement;
    for (const el of [buttons, group]) {
      expect(mediaStyle(el, 0)['flex-wrap']).toBe('wrap');
      expect(mediaStyle(el)['justify-content']).toBe('flex-end');
    }
  });

  // Da 900 px (barra desktop) i controlli non vanno a capo: la riga che non basta si risolve col pulsante solo icona
  it('nella barra desktop i controlli restano su una riga, come prima del testo ingrandito', () => {
    render(<MemoryRouter><ThemeModeProvider><Navbar /></ThemeModeProvider></MemoryRouter>);
    const buttons = screen.getByRole('link', { name: 'Accedi' }).parentElement;
    const group = buttons.parentElement;
    for (const el of [buttons, group]) expect(mediaStyle(el, 900)['flex-wrap']).toBe('nowrap');
  });
});

// Con la spaziatura del testo la barra va su due righe: il palco della landing, fisso sotto la barra, ne segue l'altezza.
describe('barra in alto: altezza pubblicata', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.documentElement.style.removeProperty('--navbar-height');
  });

  it('scrive in --navbar-height l\'altezza della riga dei controlli, la aggiorna quando cambia e la toglie allo smontaggio', () => {
    let resize;
    vi.stubGlobal('ResizeObserver', class { constructor(cb) { this.cb = cb; } observe() { resize = this.cb; } disconnect() {} });
    const height = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ height: 64 });
    const value = () => document.documentElement.style.getPropertyValue('--navbar-height');
    const { unmount } = render(<MemoryRouter><ThemeModeProvider><Navbar /></ThemeModeProvider></MemoryRouter>);
    expect(value()).toBe('64px');
    height.mockReturnValue({ height: 79 });
    resize();
    expect(value()).toBe('79px');
    unmount();
    expect(value()).toBe('');
  });

  it('una notifica di ridimensionamento già in coda che arriva dopo lo smontaggio non lancia e non riscrive il valore', () => {
    let resize;
    vi.stubGlobal('ResizeObserver', class { constructor(cb) { this.cb = cb; } observe() { resize = this.cb; } disconnect() {} });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ height: 64 });
    const value = () => document.documentElement.style.getPropertyValue('--navbar-height');
    const { unmount } = render(<MemoryRouter><ThemeModeProvider><Navbar /></ThemeModeProvider></MemoryRouter>);
    expect(value()).toBe('64px');
    unmount();
    resize();
    expect(value()).toBe('');
  });
});

// Bersaglio tocco (2.5.8): il bottone del tema accanto al marchio è almeno 40 x 40 px, non i 30 px di size="small"
describe('barra in alto: bottone del tema', () => {
  it('è almeno 40 x 40 px', () => {
    render(<MemoryRouter><ThemeModeProvider><Navbar /></ThemeModeProvider></MemoryRouter>);
    const button = screen.getByRole('button', { name: 'Modalità scura' });
    const style = mediaStyle(button, null);
    expect(parseInt(style.width, 10)).toBeGreaterThanOrEqual(40);
    expect(parseInt(style.height, 10)).toBeGreaterThanOrEqual(40);
  });
});

// Desktop: Home · Schede · Storico · Progressi (senza Gruppi, che si apre dalla card in Home e da «Apri» nei Moduli),
// pulsante diviso «Inizia allenamento ▾», tema, avatar
describe('barra in alto: desktop', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    auth.value = { user: null, isLoggedIn: false, loading: false };
  });
  const mount = (user = { username: 'atleta_demo' }, path = '/') => {
    auth.value = { user, isLoggedIn: true, loading: false };
    return render(<MemoryRouter initialEntries={[path]}><ThemeModeProvider><Navbar /></ThemeModeProvider></MemoryRouter>);
  };
  const currentLinks = () => screen.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.getAttribute('aria-label') || a.textContent);

  it('le voci sono Home, Schede, Storico, Progressi, senza Gruppi anche a modulo attivo', () => {
    mount({ username: 'atleta_demo', modules: { groups: true } });
    const items = ['Home', 'Schede', 'Storico', 'Progressi'].map((name) => screen.getByRole('link', { name }).getAttribute('href'));
    expect(items).toEqual(['/', '/schede', '/storico', '/progressi']);
    expect(screen.queryByRole('link', { name: 'Gruppi' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Allenamenti' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Dashboard' })).toBeNull();
  });

  it.each([['/', 'Home'], ['/schede', 'Schede'], ['/storico', 'Storico'], ['/progressi', 'Progressi']])('su %s la voce attiva è «%s»', (path, name) => {
    mount(undefined, path);
    expect(currentLinks()).toEqual([name]);
  });

  it('su un esercizio (/progressi/esercizi/<id>) la voce «Progressi» resta attiva, e solo quella', () => {
    mount(undefined, '/progressi/esercizi/3');
    expect(currentLinks()).toEqual(['Progressi']);
  });

  it('su una scheda (/schede/<id>) la voce «Schede» resta attiva, e solo quella', () => {
    mount(undefined, '/schede/12');
    expect(currentLinks()).toEqual(['Schede']);
  });

  it('su «Tutti gli esercizi» (/schede/esercizi) la voce «Schede» resta attiva, e solo quella', () => {
    mount(undefined, '/schede/esercizi');
    expect(currentLinks()).toEqual(['Schede']);
  });

  it('su un allenamento (/storico/<id>) la voce «Storico» resta attiva, e solo quella', () => {
    mount(undefined, '/storico/12');
    expect(currentLinks()).toEqual(['Storico']);
  });

  it('il pulsante diviso ha due bersagli: «Inizia allenamento» porta al Focus, «Altre azioni» apre il menu', () => {
    mount();
    expect(screen.getByRole('link', { name: 'Inizia allenamento' }).getAttribute('href')).toBe('/focus');
    const more = screen.getByRole('button', { name: 'Altre azioni' });
    expect(more.getAttribute('aria-haspopup')).toBe('menu');
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    const items = screen.getAllByRole('menuitem');
    expect(items.map((item) => [item.textContent, item.getAttribute('href')])).toEqual([
      ['Registra allenamento passato', '/storico'], ['Nuova misura', '/progressi?tab=body'],
    ]);
  });

  it('una voce aggiunta da fuori con onSelect è nel menu come pulsante: la scelta chiude il menu e la chiama una volta', () => {
    const onSelect = vi.fn();
    const remove = registerCenterAction({ key: 'cardio', label: 'Cardio', shortLabel: 'Cardio', Icon: DirectionsRunIcon, onSelect });
    try {
      mount();
      fireEvent.click(screen.getByRole('button', { name: 'Altre azioni' }));
      const item = screen.getByRole('menuitem', { name: 'Cardio' });
      expect(item.getAttribute('href')).toBeNull();
      fireEvent.click(item);
      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: 'Altre azioni' }).getAttribute('aria-expanded')).toBe('false');
    } finally {
      remove();
    }
    cleanup();
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Altre azioni' }));
    expect(screen.queryByRole('menuitem', { name: 'Cardio' })).toBeNull();
  });

  it('senza il modulo Misure il menu ha solo «Registra allenamento passato»', () => {
    mount({ username: 'atleta_demo', modules: { body: false } });
    fireEvent.click(screen.getByRole('button', { name: 'Altre azioni' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Registra allenamento passato']);
  });

  it('con un allenamento a metà il pulsante è «Riprendi allenamento»', () => {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ selectedDay: { id: 1 }, startTime: 1 }));
    mount();
    expect(screen.getByRole('link', { name: 'Riprendi allenamento' }).getAttribute('href')).toBe('/focus');
    expect(screen.queryByRole('link', { name: 'Inizia allenamento' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Altre azioni' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).not.toContain('Riprendi allenamento');
  });

  it('l\'avatar apre l\'Account e ha aria-current solo con l\'Account aperto', () => {
    mount();
    expect(screen.getByRole('link', { name: 'Account' }).getAttribute('href')).toBe('/account');
    expect(screen.getByRole('link', { name: 'Account' }).getAttribute('aria-current')).toBeNull();
  });

  it('con l\'Account aperto l\'avatar è la pagina corrente e nessuna voce della barra lo è', () => {
    mount(undefined, '/account');
    expect(currentLinks()).toEqual(['Account']);
  });

  it.each(['/account/dati', '/account/profilo', '/account/sicurezza'])('con %s aperto l\'avatar è la pagina corrente e nessuna voce della barra lo è', (path) => {
    mount(undefined, path);
    expect(currentLinks()).toEqual(['Account']);
  });

  it('con i Livelli aperti l\'avatar non è la pagina corrente', () => {
    mount(undefined, '/livelli');
    expect(currentLinks()).toEqual([]);
  });

  it('il pulsante diviso non c\'è per gli ospiti', () => {
    auth.value = { user: null, isLoggedIn: false, loading: false };
    render(<MemoryRouter><ThemeModeProvider><Navbar /></ThemeModeProvider></MemoryRouter>);
    expect(screen.queryByRole('link', { name: 'Inizia allenamento' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Altre azioni' })).toBeNull();
  });
});

// Telefono: in alto solo il nome scritto (il simbolo sta nel pulsante centrale della barra in basso), il tema e l'avatar
describe('barra in alto: telefono', () => {
  afterEach(() => {
    auth.value = { user: null, isLoggedIn: false, loading: false };
    window.matchMedia = realMatchMedia;
  });
  const mountPhone = () => {
    window.matchMedia = (query) => ({ matches: query.includes('max-width'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    auth.value = { user: { username: 'atleta_demo' }, isLoggedIn: true, loading: false };
    render(<MemoryRouter><ThemeModeProvider><Navbar /></ThemeModeProvider></MemoryRouter>);
  };

  it('il nome LiftIndex è scritto, senza il simbolo nel quadrato rosso', () => {
    mountPhone();
    const homeLink = screen.getByRole('link', { name: 'LiftIndex' });
    expect(within(homeLink).queryByTestId('logo-mark')).toBeNull();
  });

  it('il nome resta visibile anche sotto 360 px (non c\'è il simbolo a tenere il posto)', () => {
    mountPhone();
    expect(mediaStyle(screen.getByText('LiftIndex'), 359.95, 'max').position).not.toBe('absolute');
  });

  it('restano il selettore del tema e l\'avatar; né voci né pulsante diviso (stanno nella barra in basso)', () => {
    mountPhone();
    expect(screen.getByRole('button', { name: 'Modalità scura' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Account' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Schede' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Altre azioni' })).toBeNull();
  });
});

// Apertura della Home rossa: sul telefono dentro l'app la barra in alto diventa rossa (la prop arriva dal Layout)
describe('barra in alto: rossa con l\'apertura della Home', () => {
  afterEach(() => {
    auth.value = { user: null, isLoggedIn: false, loading: false };
    window.matchMedia = realMatchMedia;
  });
  const phoneMedia = (query) => ({ matches: query.includes('max-width'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  const mount = ({ phone = true, loggedIn = true, red = true } = {}) => {
    window.matchMedia = phone ? phoneMedia : realMatchMedia;
    auth.value = { user: loggedIn ? { username: 'atleta_demo' } : null, isLoggedIn: loggedIn, loading: false };
    const { container } = render(<MemoryRouter><ThemeModeProvider><Navbar redBar={red} /></ThemeModeProvider></MemoryRouter>);
    return container.querySelector('header');
  };
  const WHITE = 'rgb(255, 255, 255)';
  const RED = 'rgb(213, 0, 0)';

  it('sul telefono dentro l\'app: fondo rosso, nome bianco', () => {
    const bar = mount();
    expect(getComputedStyle(bar).backgroundColor).toBe(RED);
    expect(getComputedStyle(screen.getByText('LiftIndex')).color).toBe(WHITE);
  });

  it('l\'avatar è bianco con la lettera rossa, il cambio tema è bianco sul rosso', () => {
    mount();
    const avatar = screen.getByText('A');
    expect(getComputedStyle(avatar).backgroundColor).toBe(WHITE);
    expect(getComputedStyle(avatar).color).toBe(RED);
    const toggle = screen.getByRole('button', { name: /modalità scura/i });
    expect(getComputedStyle(toggle).color).toBe(WHITE);
  });

  it('il contorno del focus sulla barra rossa è bianco (5,5 : 1 sul rosso)', () => {
    const bar = mount();
    const rules = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).map((r) => r.cssText).join('\n');
    const toggle = screen.getByRole('button', { name: /modalità scura/i });
    expect(bar.className).toBeTruthy();
    expect(rules).toMatch(/Mui-focusVisible[^{]*\{[^}]*outline:\s*2px solid #fff/);
    // il logo è un link: il contorno scuro di a:focus-visible del tema deve essere battuto sulla barra rossa
    expect(rules).toMatch(/a:focus-visible[^{]*\{[^}]*outline:\s*2px solid #fff/);
    expect(bar.contains(screen.getByText('LiftIndex').closest('a'))).toBe(true);
    expect(toggle).toBeTruthy();
  });

  it('senza lo stato rosso la barra resta neutra', () => {
    const bar = mount({ red: false });
    expect(getComputedStyle(bar).backgroundColor).toBe('rgb(255, 255, 255)');
    expect(getComputedStyle(screen.getByText('A')).color).toBe('rgb(255, 255, 255)');
  });

  it('da md in su (non telefono) resta neutra anche con lo stato rosso', () => {
    const bar = mount({ phone: false });
    expect(getComputedStyle(bar).backgroundColor).toBe('rgb(255, 255, 255)');
  });

  it('per chi non è loggato resta neutra', () => {
    const bar = mount({ loggedIn: false });
    expect(getComputedStyle(bar).backgroundColor).toBe('rgb(255, 255, 255)');
  });
});

// Barra desktop: il pulsante «Inizia allenamento» («Riprendi» con un allenamento a metà) resta solo icona (▶ più la freccia del menu)
// quando la scritta intera non sta, su una riga, nella colonna destra accanto alle voci. Si misura, non si stima: un righello
// nascosto (il gruppo di pulsanti con la scritta vera) contro lo spazio che la griglia lascia alla colonna destra; così la fascia
// segue la lingua, l'allenamento a metà e la dimensione del testo. jsdom non fa il layout: i rettangoli che la barra legge sono finti.
describe('barra in alto: pulsante solo icona se la scritta non sta', () => {
  const GROUP_REST = 106; // luna (8 di margine + 40) + avatar (34) + due spazi da 12, a destra del gruppo di pulsanti
  const layout = { grid: 1000, center: 400 };
  // la larghezza del gruppo con la scritta intera segue la lunghezza della scritta (10 px a lettera + 60 di icone e margini)
  const fullWidth = (group) => group.textContent.length * 10 + 60;
  let observers;
  let observed;
  const box = (left, width) => ({ left, right: left + width, width, top: 0, bottom: 64, height: 64 });
  const available = (v) => { layout.grid = 1000; layout.center = 1000 - 2 * v; };
  const need = (label) => label.length * 10 + 60 + GROUP_REST;

  beforeEach(() => {
    localStorage.clear();
    observers = [];
    observed = [];
    vi.stubGlobal('ResizeObserver', class { constructor(cb) { observers.push(cb); } observe(el) { observed.push(el); } disconnect() {} });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      const parent = this.parentElement;
      if (parent?.classList.contains('MuiToolbar-root')) {
        const index = [...parent.children].indexOf(this);
        if (index === 0) return box(0, 150);
        if (index === 1) return box(0, layout.center);
        return box(layout.grid - 100, 100);
      }
      if (parent?.parentElement?.classList.contains('MuiToolbar-root') && parent === parent.parentElement.children[2]) {
        const kids = [...parent.children];
        const group = kids[0];
        const main = group.querySelector('a[href="/focus"]');
        const groupWidth = main && hidden(labelOf(main)) ? 80 : fullWidth(group);
        if (this === group) return box(0, groupWidth);
        if (this.classList.contains('MuiButtonGroup-root')) return box(0, fullWidth(this));
        if (this === kids[1]) return box(groupWidth + 20, 40);
        return box(groupWidth + 20 + 40 + 12, 34);
      }
      if (this.classList.contains('MuiButtonGroup-root')) return box(0, fullWidth(this));
      return box(0, 0);
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    auth.value = { user: null, isLoggedIn: false, loading: false };
  });

  const mount = (draft = false, name = draft ? 'Riprendi allenamento' : 'Inizia allenamento') => {
    if (draft) localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ selectedDay: { id: 1 }, startTime: 1 }));
    auth.value = { user: { username: 'atleta_demo' }, isLoggedIn: true, loading: false };
    render(<MemoryRouter><ThemeModeProvider><Navbar /></ThemeModeProvider></MemoryRouter>);
    return screen.getByRole('link', { name });
  };
  const remeasure = () => act(() => { observers.forEach((cb) => cb()); });
  const labelOf = (link) => link.querySelector('span:not(.MuiButton-startIcon):not(.MuiTouchRipple-root)');
  const hidden = (el) => getComputedStyle(el).position === 'absolute';

  it('se la scritta sta nella colonna destra il pulsante ha la scritta visibile e nessun tooltip', async () => {
    available(need('Inizia allenamento') + 20);
    const link = mount();
    expect(hidden(labelOf(link))).toBe(false);
    fireEvent.mouseOver(link);
    await new Promise((resolve) => { setTimeout(resolve, 250); });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('se la scritta sta di giusto resta visibile, di un pixel in meno il pulsante è solo icona', () => {
    available(need('Inizia allenamento'));
    expect(hidden(labelOf(mount()))).toBe(false);
    cleanup();
    available(need('Inizia allenamento') - 1);
    expect(hidden(labelOf(mount()))).toBe(true);
  });

  // Si rimisura quando cambia la barra (larghezza, testo ingrandito) e quando cambia la scritta (lingua, allenamento a metà)
  it('si osservano la barra e la scritta di prova', () => {
    available(need('Inizia allenamento') + 20);
    const link = mount();
    const toolbar = document.querySelector('.MuiToolbar-root');
    const ruler = link.closest('.MuiButtonGroup-root').parentElement.querySelector(':scope > .MuiButtonGroup-root[aria-hidden="true"]');
    expect(ruler).not.toBeNull();
    expect(observed).toContain(toolbar);
    expect(observed).toContain(ruler);
  });

  // Il grassetto della voce attiva cambia la larghezza del centro senza che la barra cambi: senza osservarlo, passando da /progressi a /
  // il pulsante resterebbe com'era e la misura sarebbe quella della pagina di prima
  it('si osserva anche il centro (le voci): il grassetto della voce attiva ne cambia la larghezza', () => {
    available(need('Inizia allenamento') + 20);
    mount();
    const center = screen.getByRole('link', { name: 'Home' }).parentElement; // l'elemento che contiene le voci
    expect(center.contains(screen.getByRole('link', { name: 'Progressi' }))).toBe(true);
    expect(observed).toContain(center);
  });

  // I rettangoli del browser hanno frazioni di pixel: a 941 px «Start workout» sta con 0 px di margine su `main` (non va a capo) e la
  // misura può dare un'eccedenza di qualche centesimo. Fino a 0,1 px la scritta resta
  it('un decimo di pixel di scarto non basta a nascondere la scritta, due decimi sì', () => {
    available(need('Inizia allenamento') - 0.05);
    expect(hidden(labelOf(mount()))).toBe(false);
    cleanup();
    available(need('Inizia allenamento') - 0.2);
    expect(hidden(labelOf(mount()))).toBe(true);
  });

  // Con un carattere di riserva più stretto del previsto (Roboto) la scritta può passare il margine e non stare: senza nowrap andrebbe a
  // capo e la barra si alzerebbe per un fotogramma. A regime la scritta si mostra solo se sta, quindi nowrap non cambia niente
  it('la scritta del pulsante vero non va a capo', () => {
    available(need('Inizia allenamento') + 20);
    expect(ownRulesOf(mount())).toMatch(/white-space:nowrap/);
  });

  it('solo icona: ▶ con la freccia, largo come la freccia (40 px), il nome resta e compare nel tooltip', async () => {
    available(need('Inizia allenamento') - 30);
    const link = mount();
    expect(link.querySelector('[data-testid="PlayArrowIcon"]')).toBeTruthy();
    expect(hidden(labelOf(link))).toBe(true);
    expect(ownRulesOf(link)).toMatch(/min-width:40px/);
    expect(ownRulesOf(link)).toMatch(/padding-left:4px/);
    expect(descendantRulesOf(link, '.MuiButton-startIcon')).toMatch(/margin:0/);
    fireEvent.mouseOver(link);
    expect((await screen.findByRole('tooltip')).textContent).toBe('Inizia allenamento');
  });

  it('la misura segue la scritta vera: con un allenamento a metà «Riprendi allenamento» (più lunga) non sta dove «Inizia» sta', () => {
    available(need('Inizia allenamento') + 5);
    expect(need('Riprendi allenamento')).toBeGreaterThan(need('Inizia allenamento') + 5);
    expect(hidden(labelOf(mount(false)))).toBe(false);
    cleanup();
    localStorage.clear();
    const link = mount(true);
    expect(hidden(labelOf(link))).toBe(true);
  });

  it('in inglese la scritta è più corta e sta dove quella italiana no', async () => {
    await i18n.changeLanguage('en');
    try {
      available(need('Inizia allenamento') - 1);
      expect(hidden(labelOf(mount(false, 'Start workout')))).toBe(false);
    } finally {
      await i18n.changeLanguage('it');
    }
  });

  it('quando la colonna cambia (finestra o testo) il pulsante torna alla scritta e poi di nuovo solo icona', () => {
    available(need('Inizia allenamento') - 1);
    const link = mount();
    expect(hidden(labelOf(link))).toBe(true);
    available(need('Inizia allenamento') + 10);
    remeasure();
    expect(hidden(labelOf(screen.getByRole('link', { name: 'Inizia allenamento' })))).toBe(false);
    available(need('Inizia allenamento') - 10);
    remeasure();
    expect(hidden(labelOf(screen.getByRole('link', { name: 'Inizia allenamento' })))).toBe(true);
  });

  it('il righello nascosto non è nell\'albero di accessibilità: un solo link «Inizia allenamento»', () => {
    available(500);
    mount();
    expect(screen.getAllByRole('link', { name: 'Inizia allenamento' })).toHaveLength(1);
    const ruler = document.querySelector('.MuiToolbar-root .MuiButtonGroup-root[aria-hidden="true"]');
    expect(ruler).toBeTruthy();
    expect(getComputedStyle(ruler).visibility).toBe('hidden');
  });

  // L'osservatore della misura si stacca allo smontaggio e quando il pulsante sparisce (passaggio a telefono): altrimenti continua a
  // misurare una barra che non ha più il righello
  describe('osservatore della misura', () => {
    let instances;
    beforeEach(() => {
      instances = [];
      vi.stubGlobal('ResizeObserver', class {
        constructor(cb) { this.cb = cb; this.observed = []; this.disconnected = 0; instances.push(this); }
        observe(el) { this.observed.push(el); }
        disconnect() { this.disconnected += 1; }
      });
      available(need('Inizia allenamento') + 20);
    });
    // quello della misura è l'osservatore che guarda il righello (l'altro pubblica --navbar-height)
    const measuring = () => instances.filter((i) => i.observed.some((el) => el.matches('.MuiButtonGroup-root[aria-hidden="true"]')));

    it('allo smontaggio si stacca', () => {
      mount();
      expect(measuring()).toHaveLength(1);
      expect(measuring()[0].disconnected).toBe(0);
      cleanup();
      expect(measuring()[0].disconnected).toBe(1);
    });

    it('quando il pulsante sparisce (passaggio a telefono) si stacca, e non ne parte un altro', () => {
      const listeners = new Set();
      let phone = false;
      window.matchMedia = (query) => ({
        get matches() { return phone && query.includes('max-width'); },
        media: query,
        addEventListener(_, cb) { listeners.add(cb); },
        removeEventListener(_, cb) { listeners.delete(cb); },
        addListener(cb) { listeners.add(cb); },
        removeListener(cb) { listeners.delete(cb); },
      });
      try {
        mount();
        expect(measuring()).toHaveLength(1);
        phone = true;
        act(() => { listeners.forEach((cb) => cb({ matches: true })); });
        expect(document.querySelector('.MuiButtonGroup-root')).toBeNull();
        expect(measuring()).toHaveLength(1);
        expect(measuring()[0].disconnected).toBe(1);
      } finally {
        window.matchMedia = realMatchMedia;
      }
    });
  });

  // Finché il carattere della scritta (Inter) non è arrivato le larghezze sono quelle del carattere di riserva, più strette di circa il 5%:
  // la scritta sta solo se il righello per 1,06 sta nello spazio, così la barra non si dipinge con la scritta a capo (69 px) per poi
  // correggersi, e dove la scritta sta davvero compare fin dal primo disegno. Quando il carattere della scritta è arrivato la misura è
  // esatta, anche se un altro carattere (Lexend, il titolo) è ancora in caricamento: vale `fonts.check` sul carattere della scritta
  // finché `status` è 'loading'; a caricamento finito, anche dopo un errore, la misura è esatta. A `loadingdone` e `loadingerror` si rimisura.
  describe('caratteri in caricamento', () => {
    let fonts;
    let listeners;
    beforeEach(() => {
      listeners = {};
      fonts = {
        status: 'loading',
        ready: false, // il carattere della scritta è arrivato
        check: vi.fn(() => fonts.ready),
        addEventListener: vi.fn((type, cb) => { (listeners[type] ||= new Set()).add(cb); }),
        removeEventListener: vi.fn((type, cb) => { listeners[type]?.delete(cb); }),
      };
      Object.defineProperty(document, 'fonts', { value: fonts, configurable: true });
      available(need('Inizia allenamento') + 5);
    });
    afterEach(() => { delete document.fonts; });
    // Come nel browser: dopo un errore il carattere non è mai pronto (`check` resta false) ma `status` torna 'loaded'
    const finish = (type = 'loadingdone') => act(() => {
      if (type === 'loadingdone') fonts.ready = true;
      fonts.status = 'loaded';
      listeners[type].forEach((cb) => cb());
    });
    const link = () => screen.getByRole('link', { name: 'Inizia allenamento' });

    // Il righello «Inizia allenamento» è largo 240 px: ×1,06 sono 254,4, cioè 14,4 px più dello spazio che gli serve a misura esatta
    // (la tolleranza di 0,1 px lo porta a 14,3). Una sola coppia di casi, appena sotto e appena sopra
    it('in caricamento la scritta sta solo con il 6% di margine sul righello: appena sotto solo icona, appena sopra scritta fin dal primo disegno', () => {
      available(need('Inizia allenamento') + 14.1);
      expect(hidden(labelOf(mount()))).toBe(true);
      cleanup();
      available(need('Inizia allenamento') + 14.6);
      expect(hidden(labelOf(mount()))).toBe(false);
    });

    it('a caratteri pronti la misura è esatta, senza il margine: la scritta che sta di poco resta', () => {
      fonts.ready = true;
      fonts.status = 'loaded';
      expect(hidden(labelOf(mount()))).toBe(false);
    });

    it('il carattere della scritta è arrivato ma un altro carica ancora (status loading): la misura è già esatta', () => {
      fonts.ready = true; // fonts.status resta 'loading'
      expect(fonts.status).toBe('loading');
      expect(hidden(labelOf(mount()))).toBe(false);
    });

    // `check` vuole il font della scritta (il righello), non quello del body: la mutazione che gli passa un altro font deve fallire
    it('si chiede ai caratteri se è pronto il font della scritta del righello', () => {
      mount();
      const ruler = document.querySelector('.MuiButtonGroup-root[aria-hidden="true"]').firstElementChild;
      const font = getComputedStyle(ruler).font;
      expect(font).not.toBe('');
      expect(font).not.toBe(getComputedStyle(document.body).font);
      expect(fonts.check).toHaveBeenCalledWith(font);
    });

    it('a caratteri pronti si rimisura e la scritta torna', () => {
      mount();
      expect(hidden(labelOf(link()))).toBe(true);
      finish();
      expect(hidden(labelOf(link()))).toBe(false);
    });

    // Inter non si carica: `check` resta false per sempre, ma `status` torna 'loaded' e la misura è quella esatta, senza il margine
    it('se il carattere non si carica (loadingerror) si rimisura esatta: la scritta che sta di poco compare', () => {
      mount();
      expect(hidden(labelOf(link()))).toBe(true);
      finish('loadingerror');
      expect(fonts.ready).toBe(false);
      expect(hidden(labelOf(link()))).toBe(false);
    });

    it('se il carattere non si carica, a caricamento finito il margine non c\'è nemmeno al primo disegno', () => {
      fonts.status = 'loaded'; // errore già avvenuto: check resta false
      expect(hidden(labelOf(mount()))).toBe(false);
    });

    it('a caratteri pronti e la scritta che non sta resta solo icona', () => {
      available(need('Inizia allenamento') - 30);
      mount();
      finish();
      expect(hidden(labelOf(link()))).toBe(true);
    });

    it('allo smontaggio l\'ascolto dei caratteri si toglie', () => {
      mount();
      const { calls } = fonts.addEventListener.mock;
      cleanup();
      calls.forEach(([type, cb]) => expect(fonts.removeEventListener).toHaveBeenCalledWith(type, cb));
      expect(calls.length).toBeGreaterThan(0);
    });
  });

  it('senza pulsante (ospite) non si misura niente', () => {
    available(10);
    auth.value = { user: null, isLoggedIn: false, loading: false };
    render(<MemoryRouter><ThemeModeProvider><Navbar /></ThemeModeProvider></MemoryRouter>);
    expect(document.querySelector('.MuiButtonGroup-root')).toBeNull();
  });
});

// Testo al 200% e finestra stretta (900-960 px): la scritta «LiftIndex» e le voci non entrano nelle colonne e si sovrapponevano. Sotto una
// larghezza che a 100% non si raggiunge mai (a md la barra è larga almeno 56 rem) la scritta resta solo per gli screen reader e le colonne
// sono «auto, il resto, auto»: niente ritorna uguale a prima a 100%. Nessuna misura a mano: la query a contenitore è in rem.
describe('barra in alto: testo molto ingrandito (da 900 px)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => { auth.value = { user: null, isLoggedIn: false, loading: false }; });
  const NARROW = '(max-width: 30.5rem)';
  const mount = () => {
    auth.value = { user: { username: 'atleta_demo' }, isLoggedIn: true, loading: false };
    render(<MemoryRouter><ThemeModeProvider><Navbar /></ThemeModeProvider></MemoryRouter>);
    const logo = screen.getByRole('link', { name: 'LiftIndex' });
    return { logo, word: screen.getByText('LiftIndex'), toolbar: logo.parentElement };
  };
  const css = () => [...document.querySelectorAll('style')].map((el) => el.textContent).join('');

  it('la barra (AppBar) è il contenitore su cui si misura', () => {
    const { toolbar } = mount();
    expect(isInlineContainer(toolbar.parentElement)).toBe(true);
  });

  it('la scritta LiftIndex resta solo per gli screen reader, solo da 900 px e solo sotto la soglia in rem', () => {
    const { word } = mount();
    const rules = containerRulesOf(word);
    expect(rules.map((r) => r.query)).toEqual([NARROW]);
    expect(rules[0].body).toMatch(/position:absolute/);
    expect(rules[0].body).toMatch(/width:1px/);
    expect(css()).toMatch(/@media \(min-width: ?900px\)\{@container \(max-width: ?30\.5rem\)\{/);
    expect(baseRulesOf(word)).not.toMatch(/position:absolute/);
    expect(screen.getByRole('link', { name: 'LiftIndex' })).toBeTruthy();
  });

  it('le colonne diventano «auto, il resto, auto»', () => {
    const { toolbar } = mount();
    const rules = containerRulesOf(toolbar);
    expect(rules.map((r) => r.query)).toEqual([NARROW]);
    expect(rules[0].body).toMatch(/grid-template-columns:auto minmax\(0, 1fr\) auto/);
  });

  it('a 100% la soglia non scatta mai: a md la barra è larga almeno 900 px, cioè 56 rem', () => {
    expect(30.5).toBeLessThan(900 / 16);
  });
});
