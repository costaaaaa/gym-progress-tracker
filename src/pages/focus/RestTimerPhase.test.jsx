// Recupero di Focus: con il testo al 200% (WCAG 1.4.4) le cifre non escono dallo schermo. jsdom non fa il layout: si controlla la
// struttura che permette di andare a capo, la prova vera è la misura in browser
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import RestTimerPhase from './RestTimerPhase';
import RestPlatesLine from './RestPlatesLine';
import { plannedPlates } from './platesWords';

// La riga dei dischi legge i dischi attivi dell'account (solo `plate_setup`); le altre prove di questo file non lo leggono
const auth = vi.hoisted(() => ({ value: null }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth.value }));

const noop = () => {};
const props = {
  timerDuration: 90, timerRemaining: 90, currentExerciseName: 'Trazioni', nextSet: null, nextWeightKg: null, nextTarget: '',
  weightUnit: 'kg', onAdjust: noop, onSkip: noop,
};
const renderPhase = async () => {
  await i18n.changeLanguage('it');
  render(<ThemeModeProvider><RestTimerPhase {...props} /></ThemeModeProvider>);
};

describe('testo al 200%', () => {
  it('le cifre possono andare a capo solo dopo i due punti: «01:» e «30» restano interi', async () => {
    await renderPhase();
    const digits = screen.getByText('01:30');
    expect(digits.textContent).toBe('01:30');
    const breaks = digits.querySelectorAll('wbr');
    expect(breaks).toHaveLength(1);
    expect(breaks[0].previousSibling.textContent).toBe(':');
  });

  it('l\'anello e le cifre stanno nella stessa cella di una griglia: l\'anello è sempre di 220 px, la cella cresce con le cifre', async () => {
    await renderPhase();
    const ring = screen.getByRole('progressbar', { name: 'Avanzamento del recupero' });
    const cell = ring.parentElement;
    expect(getComputedStyle(cell).display).toBe('inline-grid');
    const digitsBox = screen.getByText('01:30').parentElement;
    expect(digitsBox.parentElement).toBe(cell);
    // Le cifre non sono più sovrapposte con position: absolute (non spingerebbero la cella)
    expect(getComputedStyle(digitsBox).position).not.toBe('absolute');
  });
});

// La riga dei dischi sotto il peso della serie dopo (#149): cosa cambia rispetto alla serie appena fatta
describe('dischi nel recupero', () => {
  const NB = '\u00a0';
  const exercise = { exercise_name: 'Trazioni', planned_sets: [{ kind: 'working', min: 8, max: 8 }, { kind: 'working', min: 8, max: 8 }] };
  const bar = { barKey: 'olympic', shown: true };
  const flat = (text) => text.replaceAll(NB, ' ');
  beforeEach(() => {
    auth.value = { user: { id: 1, plate_setup: null }, weightUnit: 'kg' };
  });
  // Con la serie appena fatta a `done` kg e quella dopo a `next` kg
  const renderRest = async (done, next, extra = {}, lang = 'it') => {
    await i18n.changeLanguage(lang);
    return render(
      <ThemeModeProvider>
        <RestTimerPhase {...props} currentExercise={exercise} currentExerciseSets={done === null ? [] : [{ setNumber: 1, weight: done, reps: 8 }]}
          justDoneSet={done === null ? undefined : { setNumber: 1, weight: done, reps: 8 }} nextSet={{ isWarmup: false, workingIndex: 1, workingCount: 2 }}
          nextWeightKg={next} nextTarget="8" plates={bar} {...extra} />
      </ThemeModeProvider>,
    );
  };
  const line = () => screen.queryByTestId('rest-plates');

  it.each([
    ['la serie dopo è sotto il bilanciere', 100, 10, 'Meno del bilanciere'],
    ['la serie dopo è solo il bilanciere', 100, 20, 'Solo bilanciere'],
    ['gli stessi dischi', 100, 100, 'Stessi dischi'],
    ['solo da togliere', 110, 100, 'Togli 5 · resta 20 · 20 per lato'],
    ['solo da aggiungere', 100, 110, 'Aggiungi 5 · diventa 20 · 20 · 5 per lato'],
    ['da togliere e da aggiungere', 90, 80, 'Togli 15 · aggiungi 10 · diventa 20 · 10 per lato'],
    ['due dischi uguali da togliere si ripetono', 180, 100, 'Togli 20 · 20 · resta 20 · 20 per lato'],
    ['prima solo il bilanciere', 20, 100, 'Per lato 20 · 20'],
    ['prima sotto il bilanciere', 10, 100, 'Per lato 20 · 20'],
    ['nessuna serie appena fatta', null, 100, 'Per lato 20 · 20'],
  ])('%s', async (_name, done, next, expected) => {
    await renderRest(done, next);
    expect(flat(line().textContent)).toBe(expected);
  });

  it('da tre dischi uguali in su: «3×20» come nella finestra', async () => {
    await renderRest(null, 150);
    expect(flat(line().textContent)).toBe('Per lato 3×20 · 5');
    cleanup();
    await renderRest(190, 150);
    expect(flat(line().textContent)).toBe('Togli 20 · resta 3×20 · 5 per lato');
  });

  it('un peso scritto con una serie appena fatta senza peso (corpo libero, zero): vale «altro»', async () => {
    await renderRest(0, 100);
    expect(flat(line().textContent)).toBe('Per lato 20 · 20');
  });

  it('alla serie dopo manca qualcosa: in coda «manca 1 kg» nel colore di avviso', async () => {
    await renderRest(100, 101);
    expect(flat(line().textContent)).toBe('Stessi dischi · manca 1 kg');
    expect(getComputedStyle(screen.getByText('manca 1 kg', { normalizer: flat })).color).toBe('rgb(168, 80, 7)');
    cleanup();
    await renderRest(90, 101);
    expect(flat(line().textContent)).toBe('Togli 15 · aggiungi 20 · diventa 20 · 20 per lato · manca 1 kg');
  });

  it('i dischi sono in grassetto e a testo pieno, il resto è testo secondario', async () => {
    await renderRest(110, 100);
    const strong = [...line().querySelectorAll('strong')];
    expect(strong.map((el) => flat(el.textContent))).toEqual(['5', '20 · 20']);
    for (const el of strong) {
      expect(getComputedStyle(el).fontWeight).toBe('700');
      expect(getComputedStyle(el).color).toBe('rgb(26, 24, 22)');
    }
    expect(getComputedStyle(line()).color).not.toBe('rgb(26, 24, 22)');
  });

  it('in libbre: i pesi arrivano in kg e si leggono con i dischi in libbre', async () => {
    // 225 lb (102,06 kg) → 135 lb (61,23 kg): da 45 · 45 a 45
    await renderRest(102.06, 61.23, { weightUnit: 'lb' });
    expect(flat(line().textContent)).toBe('Togli 45 · resta 45 per lato');
  });

  it('in inglese', async () => {
    await renderRest(110, 100, {}, 'en');
    expect(flat(line().textContent)).toBe('Remove 5 · leaves 20 · 20 per side');
    cleanup();
    await renderRest(100, 110, {}, 'en');
    expect(flat(line().textContent)).toBe('Add 5 · makes 20 · 20 · 5 per side');
    cleanup();
    await renderRest(90, 80, {}, 'en');
    expect(flat(line().textContent)).toBe('Remove 15 · add 10 · makes 20 · 10 per side');
    cleanup();
    await renderRest(100, 100, {}, 'en');
    expect(flat(line().textContent)).toBe('Same plates');
    cleanup();
    await renderRest(null, 100, {}, 'en');
    expect(flat(line().textContent)).toBe('Per side 20 · 20');
  });

  it('la riga decide da sé: senza peso da caricare (0,004 kg si mostra come zero) o con il bilanciere non mostrato non disegna niente', async () => {
    await i18n.changeLanguage('it');
    for (const [plates, next] of [[bar, 0.004], [{ barKey: 'olympic', shown: false }, 100], [null, 100], [bar, null]]) {
      const { container } = render(<ThemeModeProvider><RestPlatesLine plates={plates} nextWeightKg={next} justDoneWeightKg={100} weightUnit="kg" /></ThemeModeProvider>);
      expect(container.textContent).toBe('');
      cleanup();
    }
    render(<ThemeModeProvider><RestPlatesLine plates={bar} nextWeightKg={100} justDoneWeightKg={100} weightUnit="kg" /></ThemeModeProvider>);
    expect(flat(line().textContent)).toBe('Stessi dischi');
  });

  it('con un altro bilanciere: l\'EZ da 10 kg', async () => {
    await renderRest(null, 100, { plates: { barKey: 'ez', shown: true } });
    expect(flat(line().textContent)).toBe('Per lato 20 · 20 · 5');
  });

  it.each([
    ['strumento «Dischi» spento', { plates: null }],
    ['bilanciere non mostrato (macchina senza scelta)', { plates: { barKey: 'none', shown: false } }],
    ['peso della serie dopo non noto', { nextWeightKg: null }],
    ['peso della serie dopo zero', { nextWeightKg: 0 }],
  ])('%s: la riga non c\'è', async (_name, extra) => {
    await renderRest(100, 100, extra);
    expect(line()).toBeNull();
    expect(screen.getByTestId('rest-next-set')).toBeTruthy();
  });

  it('un peso che arrotondato a 0,01 kg è zero: né la riga né il margine che la riga prende al peso', async () => {
    await renderRest(100, 0.004);
    expect(line()).toBeNull();
    expect(getComputedStyle(screen.getByTestId('rest-next-set')).marginBottom).toBe('32px');
  });

  it('è una riga di testo centrata e che va a capo, non un controllo', async () => {
    await renderRest(110, 100);
    expect(line().querySelectorAll('button, a, [role="button"]')).toHaveLength(0);
    expect(getComputedStyle(line()).textAlign).toBe('center');
    expect(getComputedStyle(line()).whiteSpace).not.toMatch(/nowrap|pre/);
    expect(line().getAttribute('aria-live')).toBeNull();
  });

  it('sta sotto il peso della serie dopo e prende il margine in basso che aveva il peso', async () => {
    await renderRest(110, 100);
    const weight = screen.getByTestId('rest-next-set');
    expect(weight.compareDocumentPosition(line()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(getComputedStyle(line()).marginBottom).toBe('32px');
    expect(getComputedStyle(weight).marginBottom).toBe('4px');
    cleanup();
    await renderRest(110, 100, { plates: null });
    expect(getComputedStyle(screen.getByTestId('rest-next-set')).marginBottom).toBe('32px');
  });
});

// Il carico pensato nel recupero (#149, PR 2): la serie appena fatta e quella dopo, ognuna con il suo peso e la sua posizione
describe('dischi nel recupero: il carico pensato', () => {
  const NB = '\u00a0';
  const flat = (text) => text.replaceAll(NB, ' ');
  const exercise = { exercise_name: 'Panca', planned_sets: [{ kind: 'working', min: 5, max: 5 }, { kind: 'working', min: 5, max: 5 }] };
  const plan = () => plannedPlates(null, 'kg', 'olympic', [100, 90, 90]);
  beforeEach(() => {
    auth.value = { user: { id: 1, plate_setup: null }, weightUnit: 'kg' };
  });
  // `planIndex` è la posizione della serie dopo, `donePlanIndex` quella della serie appena fatta (-1: riscaldamento)
  const renderRest = async (done, next, plates, lang = 'it') => {
    await i18n.changeLanguage(lang);
    return render(
      <ThemeModeProvider>
        <RestTimerPhase {...props} currentExercise={exercise} currentExerciseSets={[{ setNumber: 1, weight: done, reps: 5 }]}
          justDoneSet={{ setNumber: 1, weight: done, reps: 5 }} nextSet={{ isWarmup: false, workingIndex: 1, workingCount: 2 }}
          nextWeightKg={next} nextTarget="5" weightUnit={plates.unit ?? 'kg'} plates={{ barKey: 'olympic', shown: true, ...plates }} />
      </ThemeModeProvider>,
    );
  };
  const line = () => flat(screen.getByTestId('rest-plates').textContent);

  it('100 → 90 con il piano: togli il 5 e resta 20 · 15', async () => {
    await renderRest(100, 90, { plan: plan(), planIndex: 1, donePlanIndex: 0 });
    expect(line()).toBe('Togli 5 · resta 20 · 15 per lato');
  });

  it('gli stessi pesi senza piano: togli 20 e aggiungi 15 (i dischi più grandi)', async () => {
    await renderRest(100, 90, { plan: null, planIndex: 1, donePlanIndex: 0 });
    expect(line()).toBe('Togli 20 · aggiungi 15 · diventa 20 · 15 per lato');
  });

  it('90 → 90: stessi dischi', async () => {
    await renderRest(90, 90, { plan: plan(), planIndex: 2, donePlanIndex: 1 });
    expect(line()).toBe('Stessi dischi');
  });

  it('ultimo riscaldamento → prima serie allenante: la serie appena fatta ha i dischi più grandi, la prima allenante il piano', async () => {
    // Il riscaldamento a 60 kg (20) e la prima allenante a 100 kg (20 · 15 · 5): si aggiungono 15 e 5
    await renderRest(60, 100, { plan: plan(), planIndex: 0, donePlanIndex: -1 });
    expect(line()).toBe('Aggiungi 15 · 5 · diventa 20 · 15 · 5 per lato');
  });

  it('un riscaldamento con il peso di una serie allenante (100 kg) conta come dischi più grandi: da 20 · 20 a 20 · 15 · 5', async () => {
    await renderRest(100, 100, { plan: plan(), planIndex: 0, donePlanIndex: -1 });
    expect(line()).toBe('Togli 20 · aggiungi 15 · 5 · diventa 20 · 15 · 5 per lato');
  });

  it('la serie appena fatta con un peso diverso dal previsto (95 invece di 100) ha i dischi più grandi: 20 · 15 · 2,5', async () => {
    await renderRest(95, 90, { plan: plan(), planIndex: 1, donePlanIndex: 0 });
    expect(line()).toBe('Togli 2,5 · resta 20 · 15 per lato');
  });

  it('la serie dopo con un peso diverso dal previsto (85 invece di 90) ha i dischi più grandi', async () => {
    await renderRest(100, 85, { plan: plan(), planIndex: 1, donePlanIndex: 0 });
    expect(line()).toBe('Togli 15 · 5 · aggiungi 10 · 2,5 · diventa 20 · 10 · 2,5 per lato');
  });

  it('in libbre il peso in kg non tondo conta come il previsto: 102,05 → 92,99 kg sono 225 → 205 lb, togli 10 e resta 45 · 35', async () => {
    const lbPlan = plannedPlates(null, 'lb', 'olympic', [102.05, 92.99, 92.99]);
    await renderRest(102.05, 92.99, { plan: lbPlan, planIndex: 1, donePlanIndex: 0, unit: 'lb' });
    expect(line()).toBe('Togli 10 · resta 45 · 35 per lato');
  });

  it('in inglese i testi non cambiano', async () => {
    await renderRest(100, 90, { plan: plan(), planIndex: 1, donePlanIndex: 0 }, 'en');
    expect(line()).toBe('Remove 5 · leaves 20 · 15 per side');
  });
});
