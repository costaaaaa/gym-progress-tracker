// Card da condividere: il dialogo ha un titolo che lo nomina e l'anteprima sul canvas ha un testo alternativo
// che riporta ciò che la card mostra. Il disegno vero non gira in jsdom: si prova solo il testo.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import i18n from '../i18n';
import ShareCardDialog from './ShareCardDialog';
import { wrapsOnlyInNarrowContainer } from '../test/dialogWrap';
import { isInlineContainer, containerRulesOf } from '../test/containerCss';
import { FULL_WIDTH_DIALOG_WRAP } from '../theme/dialogActionsWrap';
import { buildShareStats } from '../utils/shareCard';
import { setBrowserTimeZone } from '../test/timeZone';
import { renderCardToCanvas, loadPhoto } from '../utils/renderShareCard';

vi.mock('../utils/analytics', () => ({ track: vi.fn() }));
vi.mock('../utils/renderShareCard', () => ({
  loadCardFonts: () => Promise.resolve(),
  renderCardToCanvas: vi.fn(),
  canvasToPngFile: () => Promise.resolve(null),
  loadPhoto: vi.fn(() => Promise.resolve(null)),
}));

const stats = () => buildShareStats({
  exercises: [{ name: 'Panca piana', muscle_group: 'petto', sets: [{ weight: 80, reps: 5 }, { weight: 80, reps: 5 }] }],
  date: '2026-10-18 10:00:00', durationSec: 3600, title: 'Petto', records: [],
});

beforeEach(() => setBrowserTimeZone('Europe/Rome'));

const mount = async (weightUnit) => {
  render(<ShareCardDialog open onClose={() => {}} stats={stats()} weightUnit={weightUnit} />);
  await act(async () => {});
};

describe('nomi accessibili', () => {
  it('il dialogo si chiama come il suo titolo', async () => {
    await mount();
    expect(screen.getByRole('dialog', { name: 'Condividi' })).toBeTruthy();
  });

  it('il titolo del dialogo è un\'intestazione di livello 2, come negli altri dialoghi', async () => {
    await mount();
    expect(screen.getByRole('heading', { level: 2, name: 'Condividi' })).toBeTruthy();
  });

  it('l\'anteprima è un\'immagine che dice cosa riporta la card', async () => {
    await mount();
    const card = screen.getByRole('img', { name: /Anteprima della card/ });
    expect(card.tagName).toBe('CANVAS');
    ['DOMENICA 18 OTTOBRE', 'Petto', '1h 00m', '\\b2\\W+SERIE', '800 kg'].forEach((text) => {
      expect(screen.getByRole('img', { name: new RegExp(text) })).toBe(card);
    });
  });

  it('in lb il testo dell\'anteprima riporta il volume in libbre', async () => {
    await mount('lb');
    expect(screen.getByRole('img', { name: /1\.764 lb/ })).toBeTruthy(); // 800 kg
    expect(screen.queryByRole('img', { name: /\bkg\b/ })).toBeNull();
  });

  it('cambiando lingua a dialogo aperto il testo dell\'anteprima segue la lingua', async () => {
    await mount();
    await act(async () => { await i18n.changeLanguage('en'); });
    try {
      expect(screen.getByRole('img', { name: /OCTOBER/i })).toBeTruthy();
      expect(screen.queryByRole('img', { name: /OTTOBRE/i })).toBeNull();
    } finally {
      await act(async () => { await i18n.changeLanguage('it'); });
    }
  });
});

// 2.1.1: la foto si sposta anche da tastiera. L'anteprima resta un'immagine; la superficie da trascinare
// è un elemento a parte, raggiungibile con Tab, che non intercetta il puntatore.
describe('foto: spostamento da tastiera', () => {
  const lastTransform = () => renderCardToCanvas.mock.calls.at(-1)[3];
  // Foto larga per default; (1000, 3000) è alta
  const withPhoto = async (width = 3000, height = 1000) => {
    loadPhoto.mockResolvedValue({ width, height });
    await mount();
    const input = document.querySelector('input[type="file"]');
    await act(async () => { fireEvent.change(input, { target: { files: [new File(['x'], 'foto.jpg', { type: 'image/jpeg' })] } }); });
    return screen.getByRole('application', { name: 'Posizione della foto' });
  };

  it('senza foto non c\'è nessuna superficie da spostare', async () => {
    await mount();
    expect(screen.queryByRole('application')).toBeNull();
  });

  it('con la foto la superficie è raggiungibile con Tab, ha nome e descrizione, e l\'anteprima resta un\'immagine', async () => {
    const surface = await withPhoto();
    expect(surface.tabIndex).toBe(0);
    expect(surface.getAttribute('aria-describedby')).toBeTruthy();
    expect(document.getElementById(surface.getAttribute('aria-describedby')).textContent).toMatch(/frecce/i);
    expect(screen.getByRole('img', { name: /Anteprima della card/ }).tagName).toBe('CANVAS');
  });

  it('le frecce spostano la foto, Maiusc di più, e si ferma agli stessi limiti del trascinamento', async () => {
    const surface = await withPhoto();
    const x0 = lastTransform().dx;
    fireEvent.keyDown(surface, { key: 'ArrowLeft' });
    const piccolo = x0 - lastTransform().dx;
    expect(piccolo).toBeGreaterThan(0);
    fireEvent.keyDown(surface, { key: 'ArrowRight' });
    expect(lastTransform().dx).toBeCloseTo(x0);
    fireEvent.keyDown(surface, { key: 'ArrowLeft', shiftKey: true });
    expect(x0 - lastTransform().dx).toBeGreaterThan(piccolo * 2);
    // Fino al limite: ci si ferma appena un passo non sposta più la foto (200 passi fissi, a macchina carica, superavano i 5 s del test)
    for (let i = 0, before = null; i < 200 && lastTransform().dx !== before; i += 1) {
      before = lastTransform().dx;
      fireEvent.keyDown(surface, { key: 'ArrowLeft', shiftKey: true });
    }
    const limite = lastTransform().dx;
    fireEvent.keyDown(surface, { key: 'ArrowLeft', shiftKey: true });
    expect(lastTransform().dx).toBe(limite);
    expect(limite).toBeLessThan(0);
  });

  it('su e giù muovono la foto in verticale', async () => {
    const surface = await withPhoto(1000, 3000);
    const y0 = lastTransform().dy;
    fireEvent.keyDown(surface, { key: 'ArrowDown' });
    expect(lastTransform().dy).toBeGreaterThan(y0);
    fireEvent.keyDown(surface, { key: 'ArrowUp' });
    expect(lastTransform().dy).toBeCloseTo(y0);
  });

  it('gli altri tasti non fanno nulla e la freccia non scorre la pagina', async () => {
    const surface = await withPhoto();
    const prima = lastTransform();
    fireEvent.keyDown(surface, { key: 'a' });
    expect(lastTransform()).toEqual(prima);
    expect(fireEvent.keyDown(surface, { key: 'ArrowLeft' })).toBe(false);
  });
});

describe('testo al 200%', () => {
  it('chi apre la finestra può passare le props di un dialogo fullWidth (finestra come contenitore, parole spezzate, bottoni a capo); senza, restano come prima', async () => {
    const { rerender } = render(<ShareCardDialog open onClose={() => {}} stats={stats()} />);
    await act(async () => {});
    const actions = () => screen.getByRole('button', { name: 'Scarica' }).parentElement;
    const paper = () => screen.getByRole('dialog');
    expect(getComputedStyle(actions()).flexWrap).toBe('nowrap');
    expect(wrapsOnlyInNarrowContainer(actions())).toBe(false);
    // La finestra è sempre un contenitore (serve alla riga che va a capo sotto i 24 rem, anche nello Storico che non passa props)
    expect(isInlineContainer(paper())).toBe(true);
    expect(getComputedStyle(paper()).overflowWrap).toBe('normal');
    rerender(<ShareCardDialog open onClose={() => {}} stats={stats()} {...FULL_WIDTH_DIALOG_WRAP} />);
    expect(wrapsOnlyInNarrowContainer(actions())).toBe(true);
    // Il contenitore è la finestra (Paper), larga al massimo 600 px: la radice è larga quanto lo schermo (a 768 px e testo al 200%, 24rem)
    expect(isInlineContainer(paper())).toBe(true);
    expect(isInlineContainer(paper().closest('.MuiDialog-root'))).toBe(false);
    expect(getComputedStyle(paper()).overflowWrap).toBe('anywhere');
  });

  it('anche senza props (Storico) sotto i 24 rem (384 px) la riga dei pulsanti va a capo e «Condividi» prende la propria larghezza: la parola non esce dal pulsante a 320-375 px', async () => {
    await mount();
    const actions = screen.getByRole('button', { name: 'Scarica' }).parentElement;
    const share = screen.getByRole('button', { name: 'Condividi' });
    // A 100% e a 390 px (sopra i 24 rem) la riga resta com'era: nessuna regola cambia la base di 0 né il nowrap
    expect(getComputedStyle(actions).flexWrap).toBe('nowrap');
    expect(getComputedStyle(share).flexBasis).toBe('0%');
    // jsdom non valuta le query a contenitore: si leggono le regole che emotion ha scritto per la riga e per il pulsante
    expect(containerRulesOf(actions)).toEqual([{ query: '(max-width: 24rem)', body: expect.stringContaining('flex-wrap:wrap;') }]);
    // Il pulsante ha anche la regola dei 19 rem (200% nel Focus): la finestra è sempre un contenitore, quindi valgono entrambe e la più
    // larga (24 rem) comprende l'altra
    expect(containerRulesOf(share)).toEqual([
      { query: '(max-width: 19rem)', body: expect.stringContaining('flex:1 1 auto;') },
      { query: '(max-width: 24rem)', body: expect.stringContaining('flex:1 1 auto;') },
    ]);
  });

  it('nella finestra stretta «Condividi» va a capo intero: la base del pulsante non è più 0, quindi la parola non si spezza', async () => {
    render(<ShareCardDialog open onClose={() => {}} stats={stats()} {...FULL_WIDTH_DIALOG_WRAP} />);
    await act(async () => {});
    const share = screen.getByRole('button', { name: 'Condividi' });
    // A 100% e nella finestra larga resta flex: 1 (base 0); nella query stretta (19rem, sul Paper) la base è quella del contenuto
    expect(getComputedStyle(share).flexBasis).toBe('0%');
    expect(containerRulesOf(share)).toEqual([
      { query: '(max-width: 19rem)', body: expect.stringContaining('flex:1 1 auto;') },
      { query: '(max-width: 24rem)', body: expect.stringContaining('flex:1 1 auto;') },
    ]);
  });
});
