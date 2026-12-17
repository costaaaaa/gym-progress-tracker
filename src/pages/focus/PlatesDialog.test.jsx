// Finestra «Dischi» di Focus: il peso scritto nel campo, il bilanciere dell'esercizio, i dischi per lato, la scelta del
// bilanciere e il collegamento a «Bilancieri e dischi». L'account è un finto che si aggiorna con updateUser, la fetch è il confine.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import PlatesDialog from './PlatesDialog';
import { plannedPlates } from './platesWords';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import { json } from '../../test/dom';

const auth = vi.hoisted(() => ({ value: null }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth.value }));

const onClose = vi.fn();
const onChooseBar = vi.fn();
let settings;

beforeEach(async () => {
  await i18n.changeLanguage('it');
  localStorage.setItem('themeMode', 'light');
  onClose.mockClear();
  onChooseBar.mockClear();
  settings = (body) => json({ success: true, plate_setup: body.plate_setup, exercise_bars: {} });
  vi.stubGlobal('fetch', vi.fn((url, init) => Promise.resolve(settings(JSON.parse(init.body)))));
});
afterEach(() => vi.unstubAllGlobals());

// Come la pagina: la scelta del bilanciere sale a chi ospita la finestra, che la rimanda giù
const Harness = ({ account, weight = '100', unit = 'kg', bar = 'olympic', plan = null, planIndex = -1 }) => {
  const [user, setUser] = useState(account);
  const [barKey, setBarKey] = useState(bar);
  auth.value = { user, weightUnit: unit, updateUser: (patch) => setUser((u) => ({ ...u, ...patch })) };
  return (
    <ThemeModeProvider>
      <PlatesDialog open weightInput={weight} weightUnit={unit} barKey={barKey} plan={plan} planIndex={planIndex} onClose={onClose}
        onChooseBar={(key) => { onChooseBar(key); setBarKey(key); }} />
    </ThemeModeProvider>
  );
};
const mount = (props = {}) => render(<Harness account={{ id: 1 }} {...props} />);
const box = () => document.querySelector('[aria-live="polite"]');
const perSide = (name) => screen.getByRole('group', { name });
const NBSP = '\u00a0';

describe('contenuto', () => {
  it('la frase a parole è anche la descrizione della finestra, così all\'apertura si sentono i dischi', () => {
    mount();
    const dialog = screen.getByRole('dialog', { name: 'Dischi' });
    const description = document.getElementById(dialog.getAttribute('aria-describedby'));
    expect(description.textContent).toBe('Per lato: 2 da 20 kg');
    expect(perSide('Per lato: 2 da 20 kg').contains(description)).toBe(true);
  });

  it('la descrizione segue il riquadro: peso non componibile e campo vuoto', () => {
    const { unmount } = mount({ weight: '101' });
    const describedBy = () => document.getElementById(screen.getByRole('dialog').getAttribute('aria-describedby')).textContent;
    expect(describedBy()).toBe('Per lato: 2 da 20 kg');
    unmount();
    mount({ weight: '' });
    expect(describedBy()).toBe('Scrivi un peso per vedere i dischi.');
  });

  it('titolo, peso scritto nel campo con la sua unità e nome e peso del bilanciere', () => {
    mount();
    expect(screen.getByRole('dialog', { name: 'Dischi' })).toBeTruthy();
    expect(screen.getByText('100 kg')).toBeTruthy();
    expect(screen.getByText('Olimpico · 20 kg')).toBeTruthy();
  });

  it('senza bilanciere: solo «Senza bilanciere», e i dischi sono tutto il peso', () => {
    mount({ bar: 'none', weight: '50' });
    expect(screen.getByText('Senza bilanciere', { selector: 'p' })).toBeTruthy();
    // 25 per lato con i dischi predefiniti: 20 e 5
    expect(box().textContent).toContain('20 · 5');
  });

  it('100 kg con l\'olimpico: 20 per lato due volte, scritti e a voce', () => {
    mount();
    expect(perSide('Per lato: 2 da 20 kg')).toBeTruthy();
    expect(box().textContent).toContain('20 · 20');
  });

  it('dischi diversi: 95 kg sono 20 · 15 · 2,5 e il nome dice ogni disco', () => {
    mount({ weight: '95' });
    expect(perSide('Per lato: 1 da 20 kg, 1 da 15 kg, 1 da 2,5 kg')).toBeTruthy();
    expect(box().textContent).toContain('20 · 15 · 2,5');
  });

  it('da tre dischi uguali si raggruppano: 150 kg sono 3×20 · 5; fino a due si ripetono', () => {
    mount({ weight: '150' });
    expect(perSide('Per lato: 3 da 20 kg, 1 da 5 kg')).toBeTruthy();
    expect(box().textContent).toContain('3×20 · 5');
    expect(box().textContent).not.toContain('20 · 20');
  });

  it('180 kg con i dischi predefiniti: 4×20', () => {
    mount({ weight: '180' });
    expect(perSide('Per lato: 4 da 20 kg')).toBeTruthy();
    expect(box().textContent).toContain('4×20');
  });

  it('il nome del riquadro non ha i «·» dell\'elenco: l\'elenco scritto e il disegno sono muti per il lettore di schermo', () => {
    mount({ weight: '95' });
    const group = perSide('Per lato: 1 da 20 kg, 1 da 15 kg, 1 da 2,5 kg');
    expect(group.getAttribute('aria-label')).toBeNull();
    expect(document.getElementById(group.getAttribute('aria-labelledby')).textContent).not.toContain('·');
    expect(group.querySelector('svg').closest('[aria-hidden="true"]')).toBeTruthy();
    const written = screen.getByText('20 · 15 · 2,5');
    expect(written.closest('[aria-hidden="true"]')).toBeTruthy();
  });

  it('è una regione che si annuncia con garbo (polite), con il suo nome', () => {
    mount();
    expect(box()).toBe(perSide('Per lato: 2 da 20 kg'));
  });
});

describe('peso non componibile e casi limite', () => {
  it('101 kg: il più vicino sotto e quanto manca, in grassetto e a parole', () => {
    mount({ weight: '101' });
    expect(screen.getByText('Con questi dischi: 100 kg')).toBeTruthy();
    const missing = screen.getByText('manca 1 kg');
    expect(getComputedStyle(missing).fontWeight).toBe('700');
    expect(box().contains(missing)).toBe(true);
  });

  it.each([['light', 'rgb(168, 80, 7)'], ['dark', 'rgb(245, 158, 11)']])('«manca» ha il colore di avviso del tema %s, non quello del testo', (mode, warning) => {
    localStorage.setItem('themeMode', mode);
    mount({ weight: '101' });
    expect(getComputedStyle(screen.getByText('manca 1 kg')).color).toBe(warning);
    expect(getComputedStyle(screen.getByText('Con questi dischi: 100 kg')).color).not.toBe(warning);
  });

  it('un peso componibile non ha le due righe', () => {
    mount();
    expect(screen.queryByText(/Con questi dischi/)).toBeNull();
    expect(screen.queryByText(/manca/)).toBeNull();
  });

  it('peso uguale al bilanciere: «Solo bilanciere», senza disegno', () => {
    mount({ weight: '20' });
    // La frase a parole (nascosta alla vista) e la stessa scritta
    expect(screen.getAllByText('Solo bilanciere')).toHaveLength(2);
    expect(perSide('Solo bilanciere')).toBeTruthy();
    expect(box().querySelector('svg')).toBeNull();
  });

  it('peso sotto il bilanciere: «Meno del bilanciere»', () => {
    mount({ weight: '10' });
    expect(perSide('Meno del bilanciere')).toBeTruthy();
    expect(box().querySelector('svg')).toBeNull();
  });

  it.each([[''], ['abc'], ['-5'], ['0']])('campo del peso «%s»: niente disegno, la frase che invita a scrivere un peso', (weight) => {
    mount({ weight });
    // La frase a parole (nascosta alla vista) e la stessa scritta
    expect(screen.getAllByText('Scrivi un peso per vedere i dischi.')).toHaveLength(2);
    expect(perSide('Scrivi un peso per vedere i dischi.')).toBeTruthy();
    expect(box().querySelector('svg')).toBeNull();
    expect(screen.queryByText(`${weight} kg`)).toBeNull();
  });

  it('un peso con decimali si scrive con la virgola italiana', () => {
    mount({ weight: '62.5' });
    expect(screen.getByText('62,5 kg')).toBeTruthy();
    expect(perSide('Per lato: 1 da 20 kg, 1 da 1,25 kg')).toBeTruthy();
  });
});

describe('libbre', () => {
  it('il peso del campo è in lb e il calcolo usa i dischi e il bilanciere in lb (45 lb)', () => {
    mount({ unit: 'lb', weight: '225' });
    expect(screen.getByText('225 lb')).toBeTruthy();
    expect(screen.getByText('Olimpico · 45 lb')).toBeTruthy();
    expect(perSide('Per lato: 2 da 45 lb')).toBeTruthy();
  });

  it('135 lb: un disco da 45 per lato; 137,5 lb: manca 2,5 lb', () => {
    mount({ unit: 'lb', weight: '137.5' });
    expect(perSide('Per lato: 1 da 45 lb')).toBeTruthy();
    expect(screen.getByText('manca 2,5 lb')).toBeTruthy();
  });
});

describe('il disegno', () => {
  it('è decorativo (aria-hidden) e ha un disco disegnato per ogni disco, con l\'etichetta sotto', () => {
    mount({ weight: '95' });
    // il disegno del bilanciere, non l'icona della X in testata
    const svg = document.querySelector('rect[data-plate]').closest('svg');
    expect(svg.closest('[aria-hidden="true"]')).toBeTruthy();
    expect([...svg.querySelectorAll('rect[data-plate]')].map((r) => r.getAttribute('data-plate'))).toEqual(['20', '15', '2.5']);
    expect([...svg.querySelectorAll('text')].map((t) => t.textContent)).toEqual(['20', '15', '2,5']);
  });

  it('l\'altezza del disco segue il peso: più pesante, più alto', () => {
    mount({ weight: '95' });
    const heights = [...document.querySelectorAll('svg rect[data-plate]')].map((r) => Number(r.getAttribute('height')));
    expect(heights[0]).toBeGreaterThan(heights[1]);
    expect(heights[1]).toBeGreaterThan(heights[2]);
  });

  it('al massimo 8 dischi, poi «+N» accanto all\'ultimo (il testo scritto li dice tutti)', () => {
    // 380 kg: 9 dischi da 20 per lato
    mount({ weight: '380' });
    expect(document.querySelectorAll('svg rect[data-plate]')).toHaveLength(8);
    expect([...document.querySelectorAll('svg text')].map((t) => t.textContent)).toContain('+1');
    expect(box().textContent).toContain('9×20');
    expect(perSide('Per lato: 9 da 20 kg')).toBeTruthy();
  });

  it('con 8 dischi non c\'è «+N»', () => {
    mount({ weight: '340' });
    expect(document.querySelectorAll('svg rect[data-plate]')).toHaveLength(8);
    expect([...document.querySelectorAll('svg text')].map((t) => t.textContent).some((s) => s.startsWith('+'))).toBe(false);
  });
});

describe('scelta del bilanciere', () => {
  const select = () => screen.getByRole('combobox', { name: 'Bilanciere' });
  const options = () => screen.getAllByRole('option').map((o) => o.textContent.replaceAll(NBSP, ' '));
  const openList = () => fireEvent.mouseDown(select());
  // Peso e unità stanno uniti da uno spazio non separabile
  const option = (name) => screen.getByRole('option', { name: (accessible) => accessible.replaceAll(NBSP, ' ') === name });

  it('la lista ha i sei del catalogo, ciascuno con il suo peso nell\'unità', () => {
    mount();
    expect(select().textContent.replaceAll(NBSP, ' ')).toBe('Olimpico 20 kg');
    openList();
    expect(options()).toEqual(['Olimpico 20 kg', 'Olimpico leggero 15 kg', 'EZ 10 kg', 'Trap bar 25 kg', 'Multipower 15 kg', 'Senza bilanciere']);
  });

  it('in libbre i pesi sono quelli in libbre', () => {
    mount({ unit: 'lb', weight: '135' });
    openList();
    expect(options()).toEqual(['Olimpico 45 lb', 'Olimpico leggero 35 lb', 'EZ 25 lb', 'Trap bar 55 lb', 'Multipower 35 lb', 'Senza bilanciere']);
  });

  it('i pesi cambiati nelle preferenze e i bilancieri personalizzati ci sono', () => {
    mount({ account: { id: 1, plate_setup: { kg: { bars: { ez: 12, c1: 16 } }, custom: [{ id: 'c1', name: 'Bar della palestra' }] } } });
    openList();
    expect(options()).toEqual(['Olimpico 20 kg', 'Olimpico leggero 15 kg', 'EZ 12 kg', 'Trap bar 25 kg', 'Multipower 15 kg', 'Senza bilanciere', 'Bar della palestra 16 kg']);
  });

  it('scegliere un bilanciere lo comunica e ricalcola subito il riquadro', () => {
    mount();
    expect(perSide('Per lato: 2 da 20 kg')).toBeTruthy();
    openList();
    fireEvent.click(option('EZ 10 kg'));
    expect(onChooseBar).toHaveBeenCalledWith('ez');
    expect(screen.getByText('EZ · 10 kg')).toBeTruthy();
    // (100 − 10) / 2 = 45 per lato
    expect(perSide('Per lato: 2 da 20 kg, 1 da 5 kg')).toBeTruthy();
    expect(select().textContent.replaceAll(NBSP, ' ')).toBe('EZ 10 kg');
  });

  it('scegliere un personalizzato mostra il suo nome e il suo peso', () => {
    mount({ account: { id: 1, plate_setup: { kg: { bars: { c1: 16 } }, custom: [{ id: 'c1', name: 'Bar della palestra' }] } } });
    openList();
    fireEvent.click(option('Bar della palestra 16 kg'));
    expect(onChooseBar).toHaveBeenCalledWith('c1');
    expect(screen.getByText('Bar della palestra · 16 kg')).toBeTruthy();
  });

  it('il bilanciere che arriva da fuori (la scelta già fatta per l\'esercizio) è quello selezionato', () => {
    mount({ bar: 'trap' });
    expect(select().textContent.replaceAll(NBSP, ' ')).toBe('Trap bar 25 kg');
    expect(screen.getByText('Trap bar · 25 kg')).toBeTruthy();
  });

  it('il campo e le voci vanno a capo invece di uscire, e hanno un\'area di tocco di almeno 44 px', () => {
    mount();
    // Col menu aperto il resto della finestra è nascosto: il campo si prende prima
    const field = select();
    openList();
    screen.getAllByRole('option').forEach((o) => {
      expect(parseInt(getComputedStyle(o).minHeight, 10)).toBeGreaterThanOrEqual(44);
      expect(getComputedStyle(o).whiteSpace).toBe('normal');
      expect(getComputedStyle(o).overflowWrap).toBe('anywhere');
    });
    expect(getComputedStyle(field).whiteSpace).toBe('normal');
  });
});

describe('«Bilancieri e dischi»', () => {
  const link = () => screen.getByRole('button', { name: 'Bilancieri e dischi' });
  const editor = () => screen.findByRole('dialog', { name: 'Bilancieri e dischi' });
  const weightOfOlympic = () => screen.getByRole('textbox', { name: 'Peso: Olimpico' });

  it('il collegamento ha un\'area di tocco di almeno 44 px e apre sopra la finestra con «Annulla» e «Salva»', async () => {
    mount();
    expect(parseInt(getComputedStyle(link()).minHeight, 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(link());
    const dialog = within(await editor());
    expect(dialog.getByRole('button', { name: 'Annulla' })).toBeTruthy();
    expect(dialog.getByRole('button', { name: 'Salva' })).toBeTruthy();
    expect(dialog.getByRole('group', { name: 'Dischi' })).toBeTruthy();
  });

  it('«Salva»: preferenze salvate, finestra chiusa, riquadro ricalcolato con i dati nuovi e fuoco sul collegamento', async () => {
    mount();
    fireEvent.click(link());
    await editor();
    fireEvent.change(weightOfOlympic(), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Bilancieri e dischi' })).toBeNull());
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ plate_setup: { kg: { bars: { olympic: 15 } } } });
    expect(screen.getByText('Olimpico · 15 kg')).toBeTruthy();
    // (100 − 15) / 2 = 42,5 per lato
    expect(perSide('Per lato: 2 da 20 kg, 1 da 2,5 kg')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(link()));
  });

  it('un salvataggio fallito non chiude: l\'errore sta nella finestra e quello che hai scritto resta', async () => {
    settings = () => json({ success: false }, 500);
    mount();
    fireEvent.click(link());
    await editor();
    fireEvent.change(weightOfOlympic(), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(screen.getAllByRole('alert').map((a) => a.textContent).join('')).toContain('Errore nel salvataggio'));
    expect(screen.getByRole('dialog', { name: 'Bilancieri e dischi' })).toBeTruthy();
    expect(weightOfOlympic().value).toBe('15');
    expect(screen.getByText('Olimpico · 20 kg')).toBeTruthy();
  });

  it('«Annulla» chiude senza salvare e il fuoco torna sul collegamento; riaprendo la bozza riparte dai dati dell\'account', async () => {
    mount();
    fireEvent.click(link());
    await editor();
    fireEvent.change(weightOfOlympic(), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Bilancieri e dischi' })).toBeNull());
    expect(fetch).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(link()));
    fireEvent.click(link());
    await editor();
    expect(weightOfOlympic().value).toBe('20');
  });
});

describe('inglese, chiusura e testo ingrandito', () => {
  it('in inglese i testi sono inglesi', async () => {
    await i18n.changeLanguage('en');
    mount({ weight: '101' });
    expect(screen.getByRole('dialog', { name: 'Plates' })).toBeTruthy();
    expect(perSide('Per side: 2 × 20 kg')).toBeTruthy();
    expect(screen.getByText('With these plates: 100 kg')).toBeTruthy();
    expect(screen.getByText('1 kg short')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Bar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Bars and plates' })).toBeTruthy();
  });

  it('«Chiudi» chiude', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('«Chiudi» è la X in testata, fuori dal titolo che dà il nome alla finestra: in fondo non c\'è nessun pulsante «Chiudi» né riga dei pulsanti', () => {
    mount();
    const dialog = screen.getByRole('dialog', { name: 'Dischi' });
    const close = within(dialog).getByRole('button', { name: 'Chiudi' });
    expect(getComputedStyle(close).height).toBe('44px');
    expect(within(dialog).getByRole('heading', { name: 'Dischi' }).contains(close)).toBe(false);
    expect(dialog.querySelector('.MuiDialogActions-root')).toBeNull();
  });

  it.each([
    ['Esc', () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })],
    ['il clic fuori', () => fireEvent.click(document.querySelector('.MuiBackdrop-root'))],
  ])('%s chiude, come prima', (_name, act) => {
    mount();
    act();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('la finestra a tutta larghezza, senza pulsanti in fondo, spezza il testo lungo come «Serie fatte»', () => {
    mount();
    expect(getComputedStyle(screen.getByRole('dialog')).overflowWrap).toBe('anywhere');
  });
});

// La spiegazione del suggerimento (#149): con la riga unica «Perché?» non sta più nella schermata, entra qui sotto «Bilancieri e dischi».
// Come la pagina: la finestra si apre e si chiude, «Non suggerire più» (`onDisableSuggested`) dice se è riuscito e, a finestra uscita,
// parte l'avviso (`onSuggestedOff`).
describe('il perché del suggerimento', () => {
  const UP = { type: 'up', suggestedKg: 100, lastKg: 97.5 };
  const onDisableSuggested = vi.fn();
  const onSuggestedOff = vi.fn();
  beforeEach(() => {
    onDisableSuggested.mockReset();
    onSuggestedOff.mockClear();
  });

  const Page = ({ suggestion = UP, unit = 'kg', weight = '100' }) => {
    const [open, setOpen] = useState(true);
    const [current, setCurrent] = useState(suggestion);
    auth.value = { user: { id: 1 }, weightUnit: unit, updateUser: () => {} };
    return (
      <ThemeModeProvider>
        <PlatesDialog open={open} onClose={() => { onClose(); setOpen(false); }} weightInput={weight} weightUnit={unit} barKey="olympic"
          onChooseBar={onChooseBar} suggestion={current} onSuggestedOff={onSuggestedOff}
          onDisableSuggested={async () => {
            const ok = await onDisableSuggested();
            if (ok) setCurrent(null);
            return ok;
          }} />
        <button type="button" onClick={() => setOpen(true)}>Riapri</button>
      </ThemeModeProvider>
    );
  };
  const section = () => screen.getByRole('heading', { level: 3 }).parentElement;
  const disable = () => screen.getByRole('button', { name: 'Non suggerire più' });

  it('senza suggerimento la finestra è quella di prima: né titolo di sezione né «Non suggerire più»', () => {
    mount();
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Non suggerire più' })).toBeNull();
  });

  it('con un numero: «Perché 100 kg» (h3) e il testo della spiegazione di oggi', () => {
    render(<Page />);
    expect(screen.getByRole('heading', { level: 3, name: 'Perché 100 kg' })).toBeTruthy();
    expect(section().textContent).toContain('L\'ultima volta hai raggiunto l\'obiettivo in tutte le serie a 97,5 kg. Prova 100 kg.');
  });

  it('senza un numero: «Peso suggerito» e il testo dello scatto', () => {
    render(<Page suggestion={{ type: 'up_step', suggestedKg: null, lastKg: 40 }} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Peso suggerito' })).toBeTruthy();
    expect(section().textContent).toContain('Prova lo scatto successivo del tuo attrezzo.');
  });

  it('meno serie dell\'ultima volta: il suo testo', () => {
    render(<Page suggestion={{ type: 'stay', suggestedKg: 60, lastKg: 60, fewerSets: true }} />);
    expect(section().textContent).toContain('hai fatto meno serie di quelle in scheda');
  });

  it('in libbre il numero è in libbre', () => {
    render(<Page unit="lb" weight="225" />);
    expect(screen.getByRole('heading', { level: 3, name: 'Perché 220,5 lb' })).toBeTruthy();
  });

  it('in inglese: «Why 100 kg» e «Stop suggesting»', async () => {
    await i18n.changeLanguage('en');
    render(<Page />);
    expect(screen.getByRole('heading', { level: 3, name: 'Why 100 kg' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stop suggesting' })).toBeTruthy();
  });

  it('sta sotto il collegamento «Bilancieri e dischi», e «Non suggerire più» sotto il testo', () => {
    render(<Page />);
    const link = screen.getByRole('button', { name: 'Bilancieri e dischi' });
    const heading = screen.getByRole('heading', { level: 3 });
    expect(link.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading.compareDocumentPosition(disable()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('«Non suggerire più» sta a filo del testo: toglie il rientro intero del bottone (18 px) e resta alto 44 px', () => {
    render(<Page />);
    expect(getComputedStyle(disable()).marginLeft).toBe('-18px');
    expect(getComputedStyle(disable()).minHeight).toBe('44px');
  });

  it('«Non suggerire più» riuscito: la finestra si chiude e solo a finestra uscita parte l\'avviso', async () => {
    onDisableSuggested.mockResolvedValue(true);
    render(<Page />);
    fireEvent.click(disable());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onSuggestedOff).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('«Non suggerire più» riuscito: la sezione resta fino all\'uscita (non sparisce mentre la finestra si chiude)', async () => {
    onDisableSuggested.mockResolvedValue(true);
    render(<Page />);
    fireEvent.click(disable());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    // La finestra sta uscendo: il titolo c'è ancora, anche se il suggerimento è già spento
    expect(screen.queryByRole('heading', { level: 3, name: 'Perché 100 kg' })).toBeTruthy();
    await waitFor(() => expect(onSuggestedOff).toHaveBeenCalled());
  });

  it('non riuscito: l\'errore è nella sezione (role alert), la finestra resta aperta e non parte l\'avviso', async () => {
    onDisableSuggested.mockResolvedValue(false);
    render(<Page />);
    // Il tocco dà il fuoco al bottone (fireEvent.click no)
    disable().focus();
    fireEvent.click(disable());
    await waitFor(() => expect(within(section()).getByRole('alert').textContent).toBe('Errore nel salvataggio. Riprova.'));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(onSuggestedOff).not.toHaveBeenCalled();
    // Il bottone c'è ancora, il fuoco non è caduto: si riprova da lì
    expect(document.activeElement).toBe(disable());
  });

  it('dopo un errore si riprova e, se riesce, l\'errore sparisce e la finestra si chiude', async () => {
    onDisableSuggested.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(<Page />);
    fireEvent.click(disable());
    await waitFor(() => expect(within(section()).getByRole('alert').textContent).not.toBe(''));
    fireEvent.click(disable());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onDisableSuggested).toHaveBeenCalledTimes(2);
  });

  it('un secondo tocco durante il salvataggio è ignorato e la finestra non si chiude finché non finisce', async () => {
    let finish;
    onDisableSuggested.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<Page />);
    fireEvent.click(disable());
    fireEvent.click(disable());
    expect(onDisableSuggested).toHaveBeenCalledTimes(1);
    expect(disable().getAttribute('aria-busy')).toBe('true');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    // La X è occupata ma non spenta (aria-disabled, non disabled: il fuoco non cade) e non chiude
    const close = screen.getByRole('button', { name: 'Chiudi' });
    expect(close.disabled).toBe(false);
    expect(close.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(close);
    fireEvent.click(document.querySelector('.MuiBackdrop-root'));
    expect(onClose).not.toHaveBeenCalled();
    finish(false);
    await waitFor(() => expect(disable().getAttribute('aria-busy')).toBe('false'));
    expect(screen.getByRole('button', { name: 'Chiudi' }).getAttribute('aria-disabled')).toBeNull();
  });

  it('l\'avviso c\'è una volta sola, anche se la finestra si riapre', async () => {
    onDisableSuggested.mockResolvedValue(true);
    render(<Page />);
    fireEvent.click(disable());
    await waitFor(() => expect(onSuggestedOff).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Riaperta davvero (il suggerimento è già spento): la finestra c'è e, richiusa, non parte un secondo avviso
    fireEvent.click(screen.getByRole('button', { name: 'Riapri' }));
    expect(screen.getByRole('dialog', { name: 'Dischi' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onSuggestedOff).toHaveBeenCalledTimes(1);
  });

  it('chiusa con la X, il fuoco torna al pulsante che aveva aperto la finestra', async () => {
    onDisableSuggested.mockResolvedValue(true);
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const opener = screen.getByRole('button', { name: 'Riapri' });
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole('dialog', { name: 'Dischi' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it('l\'errore di un salvataggio fallito non resta quando la finestra si riapre', async () => {
    onDisableSuggested.mockResolvedValue(false);
    render(<Page />);
    fireEvent.click(disable());
    await waitFor(() => expect(within(section()).getByRole('alert').textContent).toBe('Errore nel salvataggio. Riprova.'));
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Riapri' }));
    expect(within(section()).getByRole('alert').textContent).toBe('');
  });
});

// Il ricordo del suggerimento serve solo alla chiusura (la sezione non sparisce mentre la finestra esce): non passa da una serie all'altra
describe('il perché durante la chiusura', () => {
  const UP = { type: 'up', suggestedKg: 100, lastKg: 97.5 };
  const View = ({ open, suggestion }) => {
    auth.value = { user: { id: 1 }, weightUnit: 'kg', updateUser: () => {} };
    return (
      <ThemeModeProvider>
        <PlatesDialog open={open} onClose={onClose} weightInput="100" weightUnit="kg" barKey="olympic" onChooseBar={onChooseBar}
          suggestion={suggestion} onSuggestedOff={() => {}} onDisableSuggested={async () => true} />
      </ThemeModeProvider>
    );
  };

  it('aperta su una serie senza suggerimento, mentre si chiude non compare il «Perché» di una serie precedente', () => {
    const { rerender } = render(<View open suggestion={UP} />);
    expect(screen.getByRole('heading', { level: 3, name: `Perché 100${NBSP}kg` })).toBeTruthy();
    rerender(<View open={false} suggestion={UP} />);
    // La serie cambia a finestra chiusa: riscaldamento, senza storico, strumento appena spento
    rerender(<View open={false} suggestion={null} />);
    rerender(<View open suggestion={null} />);
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
    rerender(<View open={false} suggestion={null} />);
    expect(screen.getByRole('dialog', { hidden: true })).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 3, hidden: true })).toBeNull();
  });

  it('il ricordo si aggiorna a finestra aperta: se il suggerimento cambia mentre è aperta, alla chiusura resta l\'ultimo', () => {
    const { rerender } = render(<View open suggestion={UP} />);
    rerender(<View open suggestion={{ type: 'stay', suggestedKg: 80, lastKg: 80 }} />);
    rerender(<View open={false} suggestion={null} />);
    expect(screen.getByRole('heading', { level: 3, name: `Perché 80${NBSP}kg`, hidden: true })).toBeTruthy();
  });
});

// Il carico pensato (#149, PR 2): i dischi del piano e, solo quando non sono i più grandi, una riga che dice perché
describe('il carico pensato', () => {
  const NOTE = 'Dischi scelti per cambiarne meno tra una serie e l\'altra.';
  const plan = () => plannedPlates(null, 'kg', 'olympic', [100, 90, 90]);

  it('peso uguale al previsto: i dischi del piano, scritti e a voce, e la riga che spiega', () => {
    mount({ plan: plan(), planIndex: 0 });
    expect(perSide('Per lato: 1 da 20 kg, 1 da 15 kg, 1 da 5 kg')).toBeTruthy();
    expect(box().textContent).toContain('20 · 15 · 5');
    expect(screen.getByText(NOTE)).toBeTruthy();
  });

  it('la riga sta sotto i dischi, nel colore secondario, fuori dalla regione che si annuncia e senza icone', () => {
    mount({ plan: plan(), planIndex: 0 });
    const note = screen.getByText(NOTE);
    expect(box().contains(note)).toBe(false);
    expect(note.closest('[aria-live]')).toBeNull();
    expect(note.getAttribute('role')).toBeNull();
    expect(note.querySelector('svg')).toBeNull();
    expect(box().compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Il colore secondario del tema: lo stesso dell'etichetta «Per lato»
    expect(getComputedStyle(note).color).toBe(getComputedStyle(screen.getByText('Per lato', { selector: 'p' })).color);
    expect(getComputedStyle(note).color).toBe('rgb(107, 102, 99)');
  });

  it('in inglese', async () => {
    await i18n.changeLanguage('en');
    mount({ plan: plan(), planIndex: 0 });
    expect(screen.getByText('Plates chosen so you change fewer between sets.')).toBeTruthy();
  });

  it('il carico del piano è uguale ai dischi più grandi (90 kg: 20 · 15): niente riga', () => {
    mount({ weight: '90', plan: plan(), planIndex: 1 });
    expect(box().textContent).toContain('20 · 15');
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('peso scritto diverso dal previsto: i dischi più grandi e niente riga', () => {
    mount({ weight: '95', plan: plan(), planIndex: 0 });
    expect(box().textContent).toContain('20 · 15 · 2,5');
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('riscaldamento: i dischi più grandi e niente riga', () => {
    mount({ plan: plan(), planIndex: -1 });
    expect(box().textContent).toContain('20 · 20');
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('senza piano: niente riga', () => {
    mount();
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('peso non componibile: i dischi del piano, «manca» come prima e la riga', () => {
    mount({ weight: '101', plan: plannedPlates(null, 'kg', 'olympic', [101, 91]), planIndex: 0 });
    expect(box().textContent).toContain('20 · 15 · 5');
    expect(screen.getByText('manca 1 kg', { exact: false })).toBeTruthy();
    expect(screen.getByText(NOTE)).toBeTruthy();
  });
});
