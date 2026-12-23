// Pagina di un esercizio (/progressi/esercizi/:id): intestazione e ritorno, riquadri, grafico, cronologia, unità di peso,
// fuso e posizione nella seduta, id che non c'è, errore di lettura.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import i18n from '../../i18n';
import ExercisePage from './ExercisePage';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { json } from '../../test/dom';
import { mediaStyle } from '../../test/mediaStyle';
import { textBelow } from '../../test/minText';
import { setBrowserTimeZone } from '../../test/timeZone';
import { buildExerciseHistoryIndex } from '../../utils/workoutMetrics';
import { bestRecentOneRepMax } from '../../utils/percentTable';

const account = vi.hoisted(() => ({ weightUnit: 'kg' }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ weightUnit: account.weightUnit }) }));

// Una sessione di «Squat»: 15 ripetizioni con `weight` kg valgono un 1RM stimato di weight × 1,5
const workout = (id, date, weight, over = {}) => ({
  id,
  date,
  started_at: `${date.replace(' ', 'T')}+02:00`,
  time_zone: null,
  exercises: [{ exercise_id: 1, name: 'Squat', sets: [{ weight, reps: 15 }] }],
  ...over,
});

// 7 sessioni, 1RM stimato 60 66 72 90 78 84 75: la migliore è la quarta, l'ultima vale 75; record alla 2ª, 3ª e 4ª
const WEIGHTS = [40, 44, 48, 60, 52, 56, 50];
const SEVEN = WEIGHTS.map((w, i) => workout(10 + i, `2026-10-${String(i + 1).padStart(2, '0')} 10:00:00`, w));

const catalog = [{ id: 1, name: 'Squat con bilanciere', muscle_group: 'Quadricipiti' }];

const stubFetch = (records = SEVEN, { exercises = () => json({ records: catalog }), history = () => json({ records }) } = {}) => {
  vi.stubGlobal('fetch', vi.fn((url) => Promise.resolve(url.includes('read_all.php') ? exercises() : history())));
};

const Where = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{`${pathname}${search}`}</p>;
};

const open = (path = '/progressi/esercizi/1') => render(
  <ThemeModeProvider>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/progressi/esercizi/:id" element={<ExercisePage />} />
        <Route path="/progressi" element={<Where />} />
      </Routes>
    </MemoryRouter>
  </ThemeModeProvider>,
);
const mount = async (path) => {
  open(path);
  return screen.findByRole('heading', { level: 1, name: 'Squat con bilanciere' });
};

beforeEach(() => {
  account.weightUnit = 'kg';
  localStorage.setItem('themeMode', 'light');
  setBrowserTimeZone('Europe/Rome');
  stubFetch();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); localStorage.clear(); });

const section = (title) => screen.getByRole('heading', { level: 2, name: title }).closest('section');
const tile = (label) => screen.getByText(label, { selector: 'p' }).closest('.MuiCard-root');
// Le voci della cronologia, dalla più recente
const entries = () => within(section('Cronologia')).getAllByRole('listitem');
const entry = (date) => entries().find((li) => within(li).queryByText(date));

describe('intestazione', () => {
  it('h1 col nome dell\'esercizio, sotto il gruppo muscolare', async () => {
    const h1 = await mount();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(h1.parentElement.textContent).toContain('Quadricipiti');
    expect(textBelow(h1.parentElement, 16)).toEqual([]);
  });

  it('il ritorno è un collegamento a /progressi con un nome, da 44px', async () => {
    await mount();
    const back = screen.getByRole('link', { name: 'Torna ai progressi' });
    expect(back.getAttribute('href')).toBe('/progressi');
    expect(getComputedStyle(back).width).toBe('44px');
    expect(getComputedStyle(back).height).toBe('44px');
  });

  it('il titolo del documento è il nome dell\'esercizio', async () => {
    await mount();
    await waitFor(() => expect(document.title).toBe('Squat con bilanciere | LiftIndex'));
  });
});

describe('riquadri', () => {
  it('Attuale, Migliore e Sessioni, con il valore su una riga finché ci sta (con il testo al 200% a 320 px va a capo)', async () => {
    await mount();
    expect(within(tile('Attuale')).getByText('75 kg')).toBeTruthy();
    expect(within(tile('Migliore')).getByText('90 kg')).toBeTruthy();
    expect(within(tile('Sessioni')).getByText('7')).toBeTruthy();
    const value = within(tile('Attuale')).getByText('75 kg');
    // niente `nowrap`: a 100% le colonne seguono il contenuto e il valore sta su una riga; con il testo al 200% non ci starebbe e uscirebbe dal riquadro
    expect(getComputedStyle(value).whiteSpace).not.toBe('nowrap');
    expect(parseFloat(getComputedStyle(value).fontSize)).toBeGreaterThanOrEqual(16);
    expect(getComputedStyle(tile('Attuale').parentElement).display).toBe('grid');
  });
});

describe('grafico', () => {
  it('sta in una card col tipo di valore come titolo, e ha un nome che dice cosa mostra', async () => {
    await mount();
    const card = section('1RM stimato');
    expect(card.classList.contains('MuiCard-root')).toBe(true);
    expect(within(card).getByRole('img', { name: 'Grafico: 1RM stimato di Squat con bilanciere nel tempo. I valori sono nella cronologia.' })).toBeTruthy();
  });

  it('a corpo libero il tipo è «Max ripetizioni»', async () => {
    const bodyweight = [1, 2, 3].map((i) => workout(20 + i, `2026-10-0${i} 10:00:00`, 0, { exercises: [{ exercise_id: 1, name: 'Squat', sets: [{ weight: 0, reps: 10 + i }] }] }));
    stubFetch(bodyweight);
    await mount();
    expect(section('Max ripetizioni')).toBeTruthy();
    // senza peso il volume è zero: la coppia «Volume» non c'è (le altre due sì)
    expect(within(entries()[0]).getByText('Miglior serie')).toBeTruthy();
    expect(within(entries()[0]).queryByText('Volume')).toBeNull();
    expect(within(tile('Attuale')).getByText('13 rip.')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Grafico: Max ripetizioni di Squat con bilanciere nel tempo. I valori sono nella cronologia.' })).toBeTruthy();
  });

  it('dice quante sessioni di tipo diverso sono escluse, solo quando ce ne sono', async () => {
    const mixed = [workout(30, '2026-09-20 10:00:00', 0, { exercises: [{ exercise_id: 1, name: 'Squat', sets: [{ weight: 0, reps: 12 }] }] }), ...SEVEN];
    stubFetch(mixed);
    await mount();
    expect(within(section('1RM stimato')).getByText('1 sessione di tipo diverso (con peso o a corpo libero) non è nel grafico e nella cronologia')).toBeTruthy();
  });

  it('senza sessioni escluse non c\'è la nota', async () => {
    await mount();
    expect(screen.queryByText(/di tipo diverso/)).toBeNull();
  });
});

describe('cronologia', () => {
  it('è un elenco dalla sessione più recente, con data, miglior serie, valore e volume', async () => {
    await mount();
    const first = entries()[0];
    expect(within(first).getByText('07/10/2026')).toBeTruthy();
    expect(within(first).getByText('Miglior serie').nextElementSibling.textContent).toBe('50 × 15');
    expect(within(first).getByText('1RM stimato').nextElementSibling.textContent).toBe('75\u00a0kg');
    expect(within(first).getByText('Volume').nextElementSibling.textContent).toBe('750\u00a0kg');
    // la prima riga di ogni voce è la data (qui senza badge)
    expect(entries().map((li) => li.firstElementChild.textContent)).toEqual(['07/10/2026', '06/10/2026', '05/10/2026', '04/10/2026', '03/10/2026']);
  });

  it('i record hanno il segno PR accanto al valore, le altre sessioni no', async () => {
    await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Mostra tutti (7)' }));
    expect(within(entry('04/10/2026')).getByText('90 kg · PR')).toBeTruthy();
    expect(within(entry('07/10/2026')).queryByText(/PR/)).toBeNull();
    expect(within(entry('01/10/2026')).queryByText(/PR/)).toBeNull();
  });

  it('mostra le ultime 5 sessioni; «Mostra tutti» le mostra tutte, «Mostra meno» torna a 5', async () => {
    await mount();
    expect(entries()).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Mostra tutti (7)' }));
    expect(entries()).toHaveLength(7);
    fireEvent.click(screen.getByRole('button', { name: 'Mostra meno' }));
    expect(entries()).toHaveLength(5);
  });

  it('con 5 sessioni o meno non c\'è «Mostra tutti»', async () => {
    stubFetch(SEVEN.slice(0, 5));
    await mount();
    expect(entries()).toHaveLength(5);
    expect(screen.queryByRole('button', { name: /Mostra/ })).toBeNull();
  });

  it('non è una tabella e non scorre in orizzontale: ogni sessione va a capo da sola', async () => {
    await mount();
    expect(document.querySelector('table')).toBeNull();
    const scrolling = [...document.querySelectorAll('*')].filter((el) => ['auto', 'scroll'].includes(getComputedStyle(el).overflowX));
    expect(scrolling).toEqual([]);
    const list = within(entries()[0]).getByText('Miglior serie').closest('dl');
    expect(getComputedStyle(list).flexWrap).toBe('wrap');
  });

  it('da sm in su le tre coppie stanno in tre colonne uguali, sotto sm vanno a capo', async () => {
    await mount();
    const list = within(entries()[0]).getByText('Miglior serie').closest('dl');
    expect(mediaStyle(list, 600)).toMatchObject({ display: 'grid', 'grid-template-columns': 'repeat(3, minmax(0, 1fr))' });
    expect(mediaStyle(list, 0).display).toBe('flex');
  });

  it('il pulsante «Mostra tutti» è un\'area da 44px e non è rosso', async () => {
    await mount();
    const button = screen.getByRole('button', { name: 'Mostra tutti (7)' });
    expect(getComputedStyle(button).minHeight).toBe('44px');
    // inchiostro del tema chiaro (text.primary #1a1816), non il rosso #d50000: il rosso è solo per errori e marchio
    expect(getComputedStyle(button).color).toBe('rgb(26, 24, 22)');
  });
});

describe('testi', () => {
  it('nessun testo della pagina è sotto i 16px (le etichette degli assi del grafico sono dentro l\'SVG di Recharts, che qui non disegna)', async () => {
    await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Mostra tutti (7)' }));
    expect(textBelow(document.body, 16)).toEqual([]);
  });
});

describe('fuso nella cronologia', () => {
  const ny = workout(40, '2026-10-18 02:00:00', 60, { started_at: '2026-10-18T02:00:00-04:00', time_zone: 'America/New_York' });
  const rome = workout(41, '2026-10-20 02:00:00', 60, { started_at: '2026-10-20T02:00:00+02:00', time_zone: 'Europe/Rome' });

  it('una sessione fatta a New York mostra il giorno scritto e il badge, da 16px', async () => {
    stubFetch([ny, rome]);
    await mount();
    const li = entry('18/10/2026');
    const badge = within(li).getByText('New York · UTC−4').closest('.MuiChip-root');
    expect(getComputedStyle(badge).fontSize).toBe('16px');
  });

  it('una sessione nel fuso del dispositivo non ha il badge', async () => {
    stubFetch([rome, workout(42, '2026-10-22 02:00:00', 60, { started_at: '2026-10-22T02:00:00+02:00', time_zone: 'Europe/Rome' })]);
    await mount();
    expect(screen.queryByText(/UTC/)).toBeNull();
  });
});

describe('posizione dell\'esercizio nella seduta', () => {
  // La posizione c'è solo se ogni serie della seduta ha l'orario: lo Squat viene dopo la Panca nella seconda
  const withClock = (id, date, benchAt, squatAt) => workout(id, date, 60, {
    exercises: [
      { exercise_id: 1, name: 'Squat', sets: [{ weight: 60, reps: 15, seconds_from_start: squatAt }] },
      { exercise_id: 2, name: 'Panca', sets: [{ weight: 40, reps: 10, seconds_from_start: benchAt }] },
    ],
  });

  it('le sessioni con la posizione mostrano «1° esercizio» sotto la data, le altre niente', async () => {
    stubFetch([workout(50, '2026-10-18 10:00:00', 60), withClock(51, '2026-10-20 10:00:00', 600, 0), withClock(52, '2026-10-22 10:00:00', 0, 600)]);
    await mount();
    expect(within(entry('20/10/2026')).getByText('1° esercizio')).toBeTruthy();
    expect(within(entry('22/10/2026')).getByText('2° esercizio')).toBeTruthy();
    expect(within(entry('18/10/2026')).queryByText(/esercizio/)).toBeNull();
  });

  it('senza nessuna posizione non c\'è nessuna etichetta', async () => {
    await mount();
    expect(within(section('Cronologia')).queryByText(/° esercizio/)).toBeNull();
  });

  it('sta accanto al badge del fuso, non al posto suo', async () => {
    const both = withClock(53, '2026-10-18 02:00:00', 600, 0);
    stubFetch([{ ...both, started_at: '2026-10-18T02:00:00-04:00', time_zone: 'America/New_York' }]);
    await mount();
    const li = entry('18/10/2026');
    expect(within(li).getByText('New York · UTC−4')).toBeTruthy();
    expect(within(li).getByText('1° esercizio')).toBeTruthy();
  });

  it('in inglese gli ordinali sono 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st', async () => {
    const positions = [1, 2, 3, 4, 11, 12, 13, 21];
    // la posizione n è n−1 esercizi iniziati prima: servono n−1 altri esercizi nella seduta
    const records = positions.map((position, i) => workout(60 + i, `2026-10-${10 + i} 10:00:00`, 60, {
      exercises: [
        { exercise_id: 1, name: 'Squat', sets: [{ weight: 60, reps: 15, seconds_from_start: 1000 }] },
        ...Array.from({ length: position - 1 }, (_, k) => ({ exercise_id: 100 + k, name: `Altro ${k}`, sets: [{ weight: 20, reps: 10, seconds_from_start: k }] })),
      ],
    }));
    stubFetch(records);
    await i18n.changeLanguage('en');
    open();
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click(await screen.findByRole('button', { name: /Show all/ }));
    ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st'].forEach((label) => {
      expect(screen.getAllByText(`${label} exercise`).length).toBeGreaterThan(0);
    });
  });
});

describe('unità di peso', () => {
  // 50 kg × 30 = 1RM stimato di 100 kg; volume 1500 kg
  const heavy = [workout(70, '2026-10-18 10:00:00', 50, { exercises: [{ exercise_id: 1, name: 'Squat', sets: [{ weight: 50, reps: 30 }] }] })];

  it('in kg niente cambia: valori, miglior serie, volume e intestazione', async () => {
    stubFetch(heavy);
    await mount();
    expect(within(tile('Attuale')).getByText('100 kg')).toBeTruthy();
    expect(screen.getByText('50 × 30')).toBeTruthy();
    expect(screen.getByText('Volume').nextElementSibling.textContent).toBe('1.500\u00a0kg');
  });

  it('in lb il 1RM e la miglior serie sono al quarto di libbra, il volume è il totale convertito', async () => {
    account.weightUnit = 'lb';
    stubFetch(heavy);
    await mount();
    expect(within(tile('Attuale')).getByText('220,5 lb')).toBeTruthy();
    expect(within(tile('Migliore')).getByText('220,5 lb')).toBeTruthy();
    expect(screen.getByText('110,25 × 30')).toBeTruthy();
    expect(screen.getByText('Volume').nextElementSibling.textContent).toBe('3.307\u00a0lb'); // 1500 kg
    expect(screen.queryByText(/kg/)).toBeNull();
  });
});

describe('stati', () => {
  it('in caricamento mostra l\'indicatore e non lascia la pagina', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    open();
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByTestId('where')).toBeNull();
  });

  it('un id che non c\'è tra gli esercizi allenati riporta a /progressi, a dati caricati', async () => {
    open('/progressi/esercizi/999');
    expect((await screen.findByTestId('where')).textContent).toBe('/progressi');
  });

  it('errore di lettura: testo d\'errore con «Riprova» e il ritorno, senza lasciare la pagina; Riprova rilegge', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let up = false;
    stubFetch(SEVEN, { history: () => (up ? json({ records: SEVEN }) : json({}, 500)) });
    open();
    expect(await screen.findByText('Errore nel caricamento della cronologia: problema di connessione')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Progressi' })).toBeTruthy();
    expect(document.title).toBe('Progressi | LiftIndex');
    expect(screen.getByRole('link', { name: 'Torna ai progressi' }).getAttribute('href')).toBe('/progressi');
    expect(screen.queryByTestId('where')).toBeNull();
    up = true;
    fireEvent.click(screen.getByRole('button', { name: 'Riprova' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Squat con bilanciere' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // Il bottone sparisce durante la rilettura: il fuoco passa al contenitore con tabindex="-1" (nell'app il <main> del Layout), non al <body>
  describe('il fuoco da tastiera dopo «Riprova»', () => {
    const openInMain = () => render(
      <ThemeModeProvider>
        <MemoryRouter initialEntries={['/progressi/esercizi/1']}>
          <main tabIndex={-1}><Routes><Route path="/progressi/esercizi/:id" element={<ExercisePage />} /></Routes></main>
        </MemoryRouter>
      </ThemeModeProvider>,
    );

    it('rilettura riuscita: il fuoco è nel <main>, non sul <body>', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      let up = false;
      stubFetch(SEVEN, { history: () => (up ? json({ records: SEVEN }) : json({}, 500)) });
      openInMain();
      const retry = await screen.findByRole('button', { name: 'Riprova' });
      retry.focus();
      up = true;
      fireEvent.click(retry);
      expect(document.activeElement).toBe(screen.getByRole('main'));
      await screen.findByRole('heading', { level: 1, name: 'Squat con bilanciere' });
      expect(document.activeElement).not.toBe(document.body);
      expect(screen.getByRole('main').contains(document.activeElement)).toBe(true);
    });

    it('rilettura fallita di nuovo: il fuoco resta nel <main> e «Riprova» è di nuovo a schermo', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      stubFetch(SEVEN, { history: () => json({}, 500) });
      openInMain();
      const retry = await screen.findByRole('button', { name: 'Riprova' });
      retry.focus();
      fireEvent.click(retry);
      expect(document.activeElement).toBe(screen.getByRole('main'));
      await waitFor(() => expect(fetch.mock.calls.filter(([url]) => !url.includes('read_all.php'))).toHaveLength(2));
      expect(await screen.findByRole('button', { name: 'Riprova' })).toBeTruthy();
      expect(document.activeElement).not.toBe(document.body);
      expect(screen.getByRole('main').contains(document.activeElement)).toBe(true);
    });
  });
});

describe('tabella delle percentuali (#149)', () => {
  const NBSP = ' ';
  const percentButton = () => screen.queryByRole('button', { name: 'Percentuali' });
  const dialog = () => screen.getByRole('dialog', { name: 'Percentuali' });
  const loads = () => within(dialog()).getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[0].textContent);
  // Il 1RM in cima alla tabella (il testo sotto l'etichetta «1RM stimato»)
  const topValue = () => within(dialog()).getByText('1RM stimato').nextElementSibling.textContent;
  // Il server risponde dal più recente (e l'indice dello storico si fida dell'ordine): le fixture, scritte dalla più vecchia, si rigirano
  const newestFirst = (records) => [...records].reverse();
  const withEquipment = (equipment) => [{ id: 1, name: 'Squat con bilanciere', muscle_group: 'Quadricipiti', equipment }];

  it('con la metrica 1RM c\'è un bottone «Percentuali» da almeno 44 px, non rosso, sotto i riquadri', async () => {
    await mount();
    const button = percentButton();
    expect(button).toBeTruthy();
    const style = getComputedStyle(button);
    expect(parseInt(style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(style.fontSize).toBe('16px');
    // inchiostro del tema chiaro, non il rosso: il rosso è solo per errori e marchio
    expect(style.color).toBe('rgb(26, 24, 22)');
    expect(tile('Sessioni').compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(section('1RM stimato').compareDocumentPosition(button) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it('con la metrica ripetizioni (esercizio a corpo libero) il bottone non c\'è', async () => {
    const bodyweight = [1, 2, 3].map((i) => workout(20 + i, `2026-10-0${i} 10:00:00`, 0, { exercises: [{ exercise_id: 1, name: 'Squat', sets: [{ weight: 0, reps: 10 + i }] }] }));
    stubFetch(bodyweight);
    await mount();
    expect(section('Max ripetizioni')).toBeTruthy();
    expect(percentButton()).toBeNull();
  });

  it('la metrica è quella dell\'ultima sessione: a corpo libero oggi, con una serie zavorrata nello storico, il bottone non c\'è', async () => {
    // dip: ultima seduta 0×12 (la metrica diventa «ripetizioni»), quella prima 0×10 e 10×6 (un 1RM nello storico ci sarebbe)
    const dip = (id, date, sets) => workout(id, date, 0, { exercises: [{ exercise_id: 1, name: 'Dip', sets }] });
    stubFetch([
      dip(31, '2026-10-02 10:00:00', [{ weight: 0, reps: 12 }]),
      dip(30, '2026-10-01 10:00:00', [{ weight: 0, reps: 10 }, { weight: 10, reps: 6 }]),
    ]);
    await mount();
    expect(section('Max ripetizioni')).toBeTruthy();
    expect(percentButton()).toBeNull();
  });

  it('la finestra mostra la tabella dal miglior 1RM delle ultime quattro sessioni, a passi di 2,5 kg con un bilanciere', async () => {
    stubFetch(newestFirst(SEVEN), { exercises: () => json({ records: withEquipment('bilanciere') }) });
    await mount();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(percentButton());
    expect(within(dialog()).getByText('1RM stimato')).toBeTruthy();
    // ultime quattro (1RM 90, 78, 84, 75): il migliore è 90 kg
    expect(topValue()).toBe('90 kg');
    expect(within(dialog()).getByRole('table', { name: 'Carichi e ripetizioni per percentuale del 1RM' })).toBeTruthy();
    expect(loads()).toEqual(['90', '85', '80', '77,5', '72,5', '67,5', '62,5', '57,5', '55'].map((n) => `${n}${NBSP}kg`));
    // «Chiudi» è la X in testata, fuori dal titolo che dà il nome alla finestra; in fondo non c'è nessun pulsante
    const close = within(dialog()).getByRole('button', { name: 'Chiudi' });
    expect(within(dialog()).getAllByRole('button')).toEqual([close]);
    expect(within(dialog()).getByRole('heading', { name: 'Percentuali' }).contains(close)).toBe(false);
    expect(dialog().querySelector('.MuiDialogActions-root')).toBeNull();
  });

  it('conta solo le ultime quattro sessioni: una più vecchia e più pesante resta fuori', async () => {
    // 15 ripetizioni: la più vecchia (100 kg) vale un 1RM di 150, le altre quattro 60, 63, 66, 69
    const records = [100, 40, 42, 44, 46].map((w, i) => workout(40 + i, `2026-10-${String(i + 1).padStart(2, '0')} 10:00:00`, w));
    stubFetch(newestFirst(records), { exercises: () => json({ records: withEquipment('manubri') }) });
    await mount();
    fireEvent.click(percentButton());
    // il migliore delle ultime quattro è 69
    expect(topValue()).toBe('69 kg');
  });

  it('l\'attrezzo viene dal catalogo che la pagina ha già: a manubri o senza attrezzo il passo è 0,5 kg', async () => {
    stubFetch([workout(1, '2026-10-01 10:00:00', 50.2)], { exercises: () => json({ records: withEquipment('manubri') }) });
    await mount();
    fireEvent.click(percentButton());
    // 50,2 × 1,5 = 75,3 → 75,5; il 95% (71,535) → 71,5
    expect(loads()[0]).toBe(`75,5${NBSP}kg`);
    expect(loads()[1]).toBe(`71,5${NBSP}kg`);
  });

  it('senza attrezzo nel catalogo il passo è quello piccolo', async () => {
    stubFetch([workout(1, '2026-10-01 10:00:00', 50.2)]);
    await mount();
    fireEvent.click(percentButton());
    expect(loads()[0]).toBe(`75,5${NBSP}kg`);
  });

  it('in libbre il 1RM e i carichi sono in libbre', async () => {
    account.weightUnit = 'lb';
    stubFetch(newestFirst(SEVEN), { exercises: () => json({ records: withEquipment('bilanciere') }) });
    await mount();
    fireEvent.click(percentButton());
    // 90 kg = 198,5 lb (al quarto); a bilanciere a passi di 5 lb
    expect(within(dialog()).getByText('198,5 lb')).toBeTruthy();
    expect(loads()[0]).toBe(`200${NBSP}lb`);
  });

  it('«Chiudi» chiude la finestra e il fuoco torna sul bottone', async () => {
    await mount();
    fireEvent.click(percentButton());
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(percentButton());
  });
});

// Focus e Progressi leggono lo stesso storico (api/workout_history/read.php, dal più recente) e passano dallo stesso indice
// (buildExerciseHistoryIndex): per gli stessi dati la tabella parte dallo stesso 1RM.
describe('stesso 1RM di Focus (#149)', () => {
  // Dal più recente, come risponde il server. Ogni voce: le serie di ogni occorrenza dell'esercizio 1 in quella seduta
  const history = (...sessions) => sessions.map((occurrences, i) => workout(60 - i, `2026-10-${String(20 - i).padStart(2, '0')} 10:00:00`, 0, {
    exercises: occurrences.map((sets) => ({ exercise_id: 1, name: 'Squat', sets })),
  }));
  // La strada di Focus: l'indice dello storico, le sue ultime sessioni, il migliore (come in useFocusSession)
  const fromFocus = (records) => bestRecentOneRepMax(buildExerciseHistoryIndex(records)[1]?.recentSessions);
  // La strada della pagina: la tabella aperta dal bottone
  const fromPage = async (records) => {
    stubFetch(records);
    await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Percentuali' }));
    return parseFloat(within(screen.getByRole('dialog', { name: 'Percentuali' })).getByText('1RM stimato').nextElementSibling.textContent.replace(',', '.'));
  };

  it('una seduta a corpo libero fra le ultime quattro conta come una sessione: trazioni zavorrate, +10×5, 0×10, +10×5, +10×5, +30×5', async () => {
    const records = history([[{ weight: 10, reps: 5 }]], [[{ weight: 0, reps: 10 }]], [[{ weight: 10, reps: 5 }]], [[{ weight: 10, reps: 5 }]], [[{ weight: 30, reps: 5 }]]);
    // 10 × 5 → 11,7; la +30×5 (35) è la quinta, fuori
    expect(fromFocus(records)).toBe(11.7);
    expect(await fromPage(records)).toBe(11.7);
  });

  it('lo stesso esercizio due volte nella stessa seduta: conta la prima occorrenza (limite dell\'indice dello storico)', async () => {
    const records = history([[{ weight: 60, reps: 8 }], [{ weight: 80, reps: 5 }]], [[{ weight: 60, reps: 8 }]], [[{ weight: 60, reps: 8 }]], [[{ weight: 60, reps: 8 }]]);
    // 60 × 8 → 76; la seconda occorrenza (80×5 → 93,3) non conta, né per Focus né per la pagina
    expect(fromFocus(records)).toBe(76);
    expect(await fromPage(records)).toBe(76);
  });
});
