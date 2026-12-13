// La riga unica dei dischi sotto i campi della serie (#149): corpo, coda, controlli, nome per il lettore di schermo.
// L'account è finto (solo `plate_setup`), il resto è quello che WorkoutPhase le passa.
import { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';
import PlatesLine from './PlatesLine';
import { plannedPlates } from './platesWords';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import { pseudoRulesOf } from '../../test/containerCss';

const auth = vi.hoisted(() => ({ value: null }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth.value }));

const onOpen = vi.fn();
const onUseSuggested = vi.fn();
const flat = (text) => text.replaceAll(' ', ' ');
const NB = ' ';
const MINUS = '−';

const UP = { type: 'up', suggestedKg: 100, lastKg: 97.5 };

beforeEach(async () => {
  await i18n.changeLanguage('it');
  localStorage.setItem('themeMode', 'light');
  onOpen.mockClear();
  onUseSuggested.mockClear();
  auth.value = { user: { id: 1, plate_setup: null } };
});

// Un'altra riga al posto della prima, nello stesso test
const remount = (props) => { cleanup(); return mount(props); };
const mount = (props = {}) => render(
  <ThemeModeProvider>
    <PlatesLine suggestion={null} weightInput="100" weightUnit="kg" barKey="olympic" onOpen={onOpen} onUseSuggested={onUseSuggested} {...props} />
  </ThemeModeProvider>,
);
// Il bottone che apre la finestra: ha sempre aria-haspopup="dialog"
const row = () => screen.getByRole('button', { expanded: undefined, name: /^(Per lato|Per side|Solo bilanciere|Meno del bilanciere|Bar only|Less than the bar)/ });
const text = () => flat(row().closest('[data-testid="plates-line"]').textContent);

describe('il corpo', () => {
  it('con i dischi: «Per lato» e i dischi in grassetto e a testo pieno', () => {
    mount();
    expect(text()).toBe('Per lato 20 · 20');
    const bold = within(row()).getByText((_, el) => el.tagName === 'STRONG');
    expect(flat(bold.textContent)).toBe('20 · 20');
    expect(getComputedStyle(bold).fontWeight).toBe('700');
    expect(getComputedStyle(bold).color).toBe('rgb(26, 24, 22)');
  });

  it('dischi diversi, e da tre uguali in su raggruppati come nella finestra: 150 kg sono 3×20 · 5', () => {
    mount({ weightInput: '95' });
    expect(text()).toBe('Per lato 20 · 15 · 2,5');
    remount({ weightInput: '150' });
    expect(row().getAttribute('aria-label')).toBe('Per lato: 3 da 20 kg, 1 da 5 kg');
    expect(screen.getByText('3×20 · 5', { normalizer: flat })).toBeTruthy();
  });

  it('un numero di disco non si spezza: nessuno spazio dentro il «2,5» e il «·» resta attaccato al disco prima', () => {
    mount({ weightInput: '95' });
    const bold = within(row()).getByText((_, el) => el.tagName === 'STRONG');
    expect(bold.textContent).toBe('20 · 15 · 2,5');
  });

  it('peso uguale al bilanciere: «Solo bilanciere»', () => {
    mount({ weightInput: '20' });
    expect(text()).toBe('Solo bilanciere');
  });

  it('peso sotto il bilanciere: «Meno del bilanciere»', () => {
    mount({ weightInput: '15' });
    expect(text()).toBe('Meno del bilanciere');
  });

  it('in libbre il peso del campo è in libbre e il bilanciere è quello in libbre: 225 lb con l\'olimpico da 45 sono 45 · 45', () => {
    mount({ weightInput: '225', weightUnit: 'lb' });
    expect(text()).toBe('Per lato 45 · 45');
    expect(row().getAttribute('aria-label')).toBe('Per lato: 2 da 45 lb');
  });

  it('un bilanciere diverso: con l\'EZ da 10 kg i 100 kg sono 20 · 20 · 5 per lato', () => {
    mount({ barKey: 'ez' });
    expect(text()).toBe('Per lato 20 · 20 · 5');
  });

  it('in inglese: «Per side» e «Bar only»', async () => {
    await i18n.changeLanguage('en');
    mount();
    expect(text()).toBe('Per side 20 · 20');
    expect(row().getAttribute('aria-label')).toBe('Per side: 2 × 20 kg');
  });
});

describe('la coda', () => {
  it('senza suggerimento: niente coda, solo i dischi', () => {
    mount();
    expect(text()).toBe('Per lato 20 · 20');
    expect(screen.queryAllByRole('button')).toHaveLength(1);
  });

  it('manca qualcosa: «manca 1 kg» nel colore di avviso', () => {
    mount({ weightInput: '101' });
    expect(text()).toBe('Per lato 20 · 20 · manca 1 kg');
    const missing = screen.getByText('manca 1 kg', { normalizer: flat });
    expect(getComputedStyle(missing).color).toBe('rgb(168, 80, 7)');
  });

  it('manca batte «Usa»: con 101 kg e un suggerito diverso resta «manca 1 kg» e «Usa» non c\'è', () => {
    mount({ weightInput: '101', suggestion: UP });
    expect(text()).toBe('Per lato 20 · 20 · manca 1 kg');
    expect(screen.queryByRole('button', { name: /^Usa/ })).toBeNull();
  });

  it('manca batte anche la freccia: 101 kg è il suggerito ma non è componibile', () => {
    mount({ weightInput: '101', suggestion: { type: 'up', suggestedKg: 101, lastKg: 100 } });
    expect(text()).toBe('Per lato 20 · 20 · manca 1 kg');
  });

  it('suggerimento con un numero e peso scritto diverso: «Usa 100 kg»', () => {
    mount({ weightInput: '95', suggestion: UP });
    expect(text()).toBe('Per lato 20 · 15 · 2,5 · Usa 100 kg');
    expect(screen.getByRole('button', { name: `Usa 100${NB}kg` })).toBeTruthy();
  });

  it('peso scritto uguale al suggerito, con una differenza: solo la differenza, «↑ +2,5 kg»', () => {
    mount({ suggestion: UP });
    expect(text()).toBe('Per lato 20 · 20 · ↑ +2,5 kg');
  });

  it('scarico: «↓ −10 kg» con il segno meno vero', () => {
    mount({ suggestion: { type: 'deload', suggestedKg: 100, lastKg: 110 } });
    expect(text()).toBe(`Per lato 20 · 20 · ↓ ${MINUS}10 kg`);
  });

  it.each([
    ['resta', { type: 'stay', suggestedKg: 100, lastKg: 100 }, '= Stesso peso dell\'ultima volta'],
    ['resta senza criterio', { type: 'stay_no_criterion', suggestedKg: 100, lastKg: 100 }, '= Stesso peso dell\'ultima volta'],
    ['torna a X', { type: 'back', suggestedKg: 100, lastKg: 90 }, '↑ Torna a 100 kg'],
  ])('%s: il testo della riga di oggi', (_name, suggestion, tail) => {
    mount({ suggestion });
    expect(text()).toBe(`Per lato 20 · 20 · ${tail}`);
  });

  it.each([
    ['sali di uno scatto', { type: 'up_step', suggestedKg: null, lastKg: 40 }, '↑ Sali di uno scatto'],
    ['scarica di uno o due scatti', { type: 'deload_step', suggestedKg: null, lastKg: 40 }, '↓ Scarica di uno o due scatti'],
  ])('%s: senza numero non c\'è «Usa», con qualunque peso scritto', (_name, suggestion, tail) => {
    mount({ suggestion, weightInput: '95' });
    expect(text()).toBe(`Per lato 20 · 15 · 2,5 · ${tail}`);
    expect(screen.queryByRole('button', { name: /^Usa/ })).toBeNull();
  });

  it('con «Solo bilanciere» la coda vale lo stesso', () => {
    mount({ weightInput: '20', suggestion: { type: 'stay', suggestedKg: 20, lastKg: 20 } });
    expect(text()).toBe('Solo bilanciere · = Stesso peso dell\'ultima volta');
  });

  it('in libbre: il suggerito è in libbre al quarto, «Usa 220,5 lb» e la differenza in libbre', () => {
    mount({ weightInput: '225', weightUnit: 'lb', suggestion: { type: 'up', suggestedKg: 100, lastKg: 97.5 } });
    expect(text()).toBe('Per lato 45 · 45 · Usa 220,5 lb');
    remount({ weightInput: '225', weightUnit: 'lb', suggestion: { type: 'up', suggestedKg: 102.06, lastKg: 99.79 } });
    expect(text()).toBe('Per lato 45 · 45 · ↑ +5 lb');
  });

  it('in libbre il confronto è sul peso mostrato, non sui kg: 102,05 kg e il campo «225» sono lo stesso peso (225 lb)', () => {
    // 102,05 kg sono 224,98 lb, cioè 225 al quarto di libbra; in kg sarebbe diverso dal 102,06 che il campo ha scritto
    mount({ weightInput: '225', weightUnit: 'lb', suggestion: { type: 'up', suggestedKg: 102.05, lastKg: 99.79 } });
    expect(text()).toBe('Per lato 45 · 45 · ↑ +5 lb');
    expect(screen.queryByRole('button', { name: /^Usa/ })).toBeNull();
  });

  it('in inglese: «Use 100 kg»', async () => {
    await i18n.changeLanguage('en');
    mount({ weightInput: '95', suggestion: UP });
    expect(text()).toBe('Per side 20 · 15 · 2.5 · Use 100 kg');
  });

  it('il «·» e la freccia sono muti per il lettore di schermo', () => {
    mount({ suggestion: UP });
    const dots = [...row().querySelectorAll('[aria-hidden="true"]')];
    expect(dots.map((el) => flat(el.textContent).trim())).toEqual(expect.arrayContaining(['·', '↑']));
  });
});

describe('i controlli', () => {
  it('il clic sulla riga apre la finestra', () => {
    mount();
    fireEvent.click(row());
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onUseSuggested).not.toHaveBeenCalled();
  });

  it('«Usa» scrive il suggerito (in kg, come testo) e non apre la finestra', () => {
    mount({ weightInput: '95', suggestion: UP });
    fireEvent.click(screen.getByRole('button', { name: `Usa 100${NB}kg` }));
    expect(onUseSuggested).toHaveBeenCalledWith('100');
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('i due bottoni sono fratelli: nessuno dentro l\'altro, nessun bottone dentro un bottone', () => {
    const { container } = mount({ weightInput: '95', suggestion: UP });
    const use = screen.getByRole('button', { name: `Usa 100${NB}kg` });
    expect(row().contains(use)).toBe(false);
    expect(use.contains(row())).toBe(false);
    expect(container.querySelectorAll('button button')).toHaveLength(0);
    expect(use.parentElement).toBe(row().parentElement);
  });

  it('il «·» prima di «Usa» sta dentro il bottone della riga, in fondo: fuori ci sono solo i due bottoni', () => {
    mount({ weightInput: '95', suggestion: UP });
    const use = screen.getByRole('button', { name: `Usa 100${NB}kg` });
    expect(flat(row().textContent)).toBe('Per lato 20 · 15 · 2,5 ·');
    // Il «·» è muto per il lettore di schermo
    expect(flat([...row().querySelectorAll('[aria-hidden="true"]')].at(-1).textContent)).toBe(' ·');
    expect([...row().parentElement.children]).toEqual([row(), use]);
    // Il nome del bottone non cambia: ha l'aria-label
    expect(row().getAttribute('aria-label')).toBe('Per lato: 1 da 20 kg, 1 da 15 kg, 1 da 2,5 kg');
    // Fra il bottone della riga e «Usa» c'è uno spazio dove andare a capo
    expect(row().nextSibling.textContent).toBe(' ');
  });

  it('con una coda a testo il «·» resta dentro il bottone, prima della coda', () => {
    mount({ suggestion: UP });
    expect(flat(row().textContent)).toBe('Per lato 20 · 20 · ↑ +2,5 kg');
    expect([...row().parentElement.children]).toEqual([row()]);
  });

  it('il contorno del fuoco da tastiera sta fuori dalla riga, a 1 px (la riga parte 4 px sotto i campi, così l’anello non arriva al loro bordo), e non tocca il testo', () => {
    mount();
    const ring = pseudoRulesOf(row(), '.Mui-focusVisible::before');
    expect(ring).toContain('outline:2px solid');
    expect(ring.slice(ring.lastIndexOf('outline-offset'))).toMatch(/^outline-offset:1px/);
  });

  it('dopo «Usa» il fuoco va sul bottone della riga: «Usa» sparisce con il cambio di coda e il fuoco non cade sulla pagina', () => {
    // Come la pagina: «Usa» scrive il peso nel campo e la riga si rilegge
    function Page() {
      const [weight, setWeight] = useState('95');
      return (
        <ThemeModeProvider>
          <PlatesLine suggestion={UP} weightInput={weight} weightUnit="kg" barKey="olympic" onOpen={onOpen} onUseSuggested={(kg) => setWeight(kg)} />
        </ThemeModeProvider>
      );
    }
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: `Usa 100${NB}kg` }));
    expect(screen.queryByRole('button', { name: `Usa 100${NB}kg` })).toBeNull();
    expect(text()).toBe('Per lato 20 · 20 · ↑ +2,5 kg');
    expect(document.activeElement).toBe(row());
  });

  it('l\'apertura dà il fuoco al bottone prima di aprire (alcuni browser non lo danno al tocco)', () => {
    mount();
    fireEvent.click(row());
    expect(document.activeElement).toBe(row());
  });

  it('il bottone annuncia che apre una finestra', () => {
    mount();
    expect(row().getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('copre tutta la riga con uno pseudo-elemento, e «Usa» sta sopra con la sua area di tocco da 44 px', () => {
    mount({ weightInput: '95', suggestion: UP });
    const before = pseudoRulesOf(row(), '::before');
    expect(before).toContain('position:absolute');
    expect(before).toContain('inset:0');
    const use = screen.getByRole('button', { name: `Usa 100${NB}kg` });
    expect(getComputedStyle(use).position).toBe('relative');
    expect(getComputedStyle(use).zIndex).toBe('1');
    expect(pseudoRulesOf(use, '::after')).toContain('width:max(100%, 44px)');
  });

  it('la riga è alta almeno 44 px e il bottone non è posizionato (lo pseudo-elemento si stende sulla riga)', () => {
    mount();
    expect(getComputedStyle(row().closest('[data-testid="plates-line"]')).minHeight).toBe('44px');
    expect(getComputedStyle(row().closest('[data-testid="plates-line"]')).position).toBe('relative');
    expect(getComputedStyle(row()).position).toBe('static');
  });
});

describe('lettore di schermo', () => {
  it('il nome è la frase della finestra, a parole con le unità', () => {
    mount();
    expect(row().getAttribute('aria-label')).toBe('Per lato: 2 da 20 kg');
    remount({ weightInput: '95' });
    expect(screen.getByRole('button', { name: 'Per lato: 1 da 20 kg, 1 da 15 kg, 1 da 2,5 kg' })).toBeTruthy();
  });

  it('con la coda a testo, il nome la dice: «manca 1 kg» e «+2,5 kg rispetto all\'ultima volta»', () => {
    mount({ weightInput: '101' });
    expect(row().getAttribute('aria-label')).toBe(`Per lato: 2 da 20 kg; manca 1${NB}kg`);
    remount({ suggestion: UP });
    expect(screen.getByRole('button', { name: `Per lato: 2 da 20 kg; +2,5${NB}kg rispetto all'ultima volta` })).toBeTruthy();
  });

  it('«Usa» non entra nel nome della riga: è un bottone a parte', () => {
    mount({ weightInput: '95', suggestion: UP });
    expect(row().getAttribute('aria-label')).toBe('Per lato: 1 da 20 kg, 1 da 15 kg, 1 da 2,5 kg');
  });

  it('«Solo bilanciere» e «Meno del bilanciere» sono già parole', () => {
    mount({ weightInput: '20' });
    expect(row().getAttribute('aria-label')).toBe('Solo bilanciere');
    remount({ weightInput: '15' });
    expect(screen.getByRole('button', { name: 'Meno del bilanciere' })).toBeTruthy();
  });

  it('niente aria-live: la riga cambia a ogni tasto', () => {
    const { container } = mount({ weightInput: '95', suggestion: UP });
    expect(container.querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull();
  });

  it('il segno «›» in fondo è decorativo', () => {
    mount();
    const chevron = row().closest('[data-testid="plates-line"]').querySelector('svg');
    expect(chevron.getAttribute('aria-hidden')).toBe('true');
  });
});

// Il carico pensato (#149, PR 2): il piano dei pesi previsti 100, 90, 90 (20 · 15 · 5, 20 · 15, 20 · 15) al posto dei dischi più grandi
describe('il carico pensato', () => {
  const plan = () => plannedPlates(null, 'kg', 'olympic', [100, 90, 90]);

  it('peso uguale al previsto della serie: il carico del piano, 20 · 15 · 5 invece di 20 · 20', () => {
    mount({ weightInput: '100', plan: plan(), planIndex: 0 });
    expect(text()).toBe('Per lato 20 · 15 · 5');
    expect(row().getAttribute('aria-label')).toBe('Per lato: 1 da 20 kg, 1 da 15 kg, 1 da 5 kg');
  });

  it('la serie dopo, 90 kg, ha 20 · 15 (lo stesso dei dischi più grandi)', () => {
    mount({ weightInput: '90', plan: plan(), planIndex: 1 });
    expect(text()).toBe('Per lato 20 · 15');
  });

  it('peso scritto diverso dal previsto: i dischi più grandi', () => {
    mount({ weightInput: '95', plan: plan(), planIndex: 0 });
    expect(text()).toBe('Per lato 20 · 15 · 2,5');
  });

  it('riscaldamento (posizione -1): i dischi più grandi, anche con il peso di una serie allenante', () => {
    mount({ weightInput: '100', plan: plan(), planIndex: -1 });
    expect(text()).toBe('Per lato 20 · 20');
  });

  it('senza piano: i dischi più grandi, come prima', () => {
    mount({ weightInput: '100', plan: null, planIndex: 0 });
    expect(text()).toBe('Per lato 20 · 20');
  });

  it('in libbre: 102,05 kg previsti e «225» nel campo sono lo stesso peso, il piano vale', () => {
    const lbPlan = plannedPlates(null, 'lb', 'olympic', [102.05, 92.99, 92.99]);
    mount({ weightInput: '225', weightUnit: 'lb', plan: lbPlan, planIndex: 0 });
    expect(text()).toBe('Per lato 45 · 35 · 10');
  });

  it('la coda («manca», «Usa», differenza) non cambia: con il carico del piano il suggerimento resta «↑ +2,5 kg»', () => {
    mount({ weightInput: '100', suggestion: UP, plan: plan(), planIndex: 0 });
    expect(text()).toBe('Per lato 20 · 15 · 5 · ↑ +2,5 kg');
  });
});
