// Card da condividere: il dialogo ha un titolo che lo nomina e l'anteprima sul canvas ha un testo alternativo
// che riporta ciò che la card mostra. Il disegno vero non gira in jsdom: si prova solo il testo.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import i18n from '../i18n';
import ShareCardDialog from './ShareCardDialog';
import { isInlineContainer, containerRulesOf, ownRulesOf } from '../test/containerCss';
import { FULL_WIDTH_DIALOG_WRAP } from '../theme/dialogActionsWrap';
import { buildShareStats } from '../utils/shareCard';
import { setBrowserTimeZone } from '../test/timeZone';
import { renderCardToCanvas, loadPhoto, canvasToPngFile } from '../utils/renderShareCard';

vi.mock('../utils/analytics', () => ({ track: vi.fn() }));
vi.mock('../utils/renderShareCard', () => ({
  loadCardFonts: () => Promise.resolve(),
  renderCardToCanvas: vi.fn(),
  canvasToPngFile: vi.fn(() => Promise.resolve(null)),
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

describe('X «Chiudi» in testata', () => {
  it('è da 44 × 44 px e non si restringe, come la X delle altre finestre', async () => {
    await mount();
    const x = screen.getByRole('button', { name: 'Chiudi' });
    expect(getComputedStyle(x).width).toBe('44px');
    expect(getComputedStyle(x).height).toBe('44px');
    expect(getComputedStyle(x).flexShrink).toBe('0');
  });

  it('prende il colore del testo della finestra (quello del titolo), non il grigio dei pulsanti-icona', async () => {
    await mount();
    const x = screen.getByRole('button', { name: 'Chiudi' });
    const title = screen.getByRole('heading', { level: 2, name: 'Condividi' });
    expect(getComputedStyle(x).color).toBe(getComputedStyle(title).color);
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
    // Senza props la riga non ha regole a contenitore né `overflow-wrap` proprio. Il primo controllo da solo non vede un `actionsSx` di
    // default con le regole della Focus: senza finestra-contenitore sopra, quelle regole non si applicano mai e `containerRulesOf` è vuoto
    expect(containerRulesOf(actions())).toEqual([]);
    expect(ownRulesOf(actions())).not.toContain('overflow-wrap');
    expect(isInlineContainer(paper())).toBe(false);
    expect(getComputedStyle(paper()).overflowWrap).toBe('normal');
    rerender(<ShareCardDialog open onClose={() => {}} stats={stats()} {...FULL_WIDTH_DIALOG_WRAP} />);
    // La riga va a capo comunque (vedi sotto): con le props si aggiunge solo la parola che si spezza nella query stretta
    expect(containerRulesOf(actions())).toEqual([{ query: '(max-width: 19rem)', body: expect.stringContaining('overflow-wrap:anywhere') }]);
    // Il contenitore è la finestra (Paper), larga al massimo 600 px: la radice è larga quanto lo schermo (a 768 px e testo al 200%, 24rem)
    expect(isInlineContainer(paper())).toBe(true);
    expect(isInlineContainer(paper().closest('.MuiDialog-root'))).toBe(false);
    expect(getComputedStyle(paper()).overflowWrap).toBe('anywhere');
  });
});

// Il perché di base `auto`, gap e riga che va a capo sta nei commenti della riga dei pulsanti, nel componente
describe('riga dei pulsanti', () => {
  it('«Condividi» ha la base del suo testo e la riga dei pulsanti va a capo, senza props (Storico) come con (Riepilogo)', async () => {
    const { rerender } = render(<ShareCardDialog open onClose={() => {}} stats={stats()} />);
    await act(async () => {});
    const actions = () => screen.getByRole('button', { name: 'Scarica' }).parentElement;
    const share = () => screen.getByRole('button', { name: 'Condividi' });
    for (const props of [{}, FULL_WIDTH_DIALOG_WRAP]) {
      rerender(<ShareCardDialog open onClose={() => {}} stats={stats()} {...props} />);
      expect(getComputedStyle(actions()).flexWrap).toBe('wrap');
      expect(getComputedStyle(share()).flexBasis).toBe('auto');
      expect(getComputedStyle(share()).flexGrow).toBe('1');
    }
  });

  it('«Condividi» ha 4 px di padding laterale, quanti ne servono al margine di -4 px dell\'icona: icona e testo restano dentro il pulsante', async () => {
    render(<ShareCardDialog open onClose={() => {}} stats={stats()} />);
    await act(async () => {});
    const rules = ownRulesOf(screen.getByRole('button', { name: 'Condividi' }));
    expect(rules).toContain('padding-left:4px');
    expect(rules).toContain('padding-right:4px');
    expect(ownRulesOf(screen.getByRole('button', { name: 'Scarica' }))).not.toContain('padding-left:4px');
  });

  it('lo spazio fra i pulsanti è del gap (16 px in fila, 8 fra le righe), non del margine di MUI: il primo pulsante di ogni riga è allineato', async () => {
    const { rerender } = render(<ShareCardDialog open onClose={() => {}} stats={stats()} />);
    await act(async () => {});
    const actions = () => screen.getByRole('button', { name: 'Scarica' }).parentElement;
    for (const props of [{}, FULL_WIDTH_DIALOG_WRAP]) {
      rerender(<ShareCardDialog open onClose={() => {}} stats={stats()} {...props} />);
      expect(actions().classList.contains('MuiDialogActions-spacing')).toBe(false);
      expect(ownRulesOf(actions())).toContain('column-gap:16px');
      expect(ownRulesOf(actions())).toContain('row-gap:8px');
    }
  });
});

// Il perché dell'icona e della regione `aria-live`: i commenti di «Copia» in ShareCardDialog.jsx
describe('pulsante «Copia»', () => {
  beforeEach(() => {
    vi.stubGlobal('ClipboardItem', class { constructor(items) { this.items = items; } });
    Object.defineProperty(navigator, 'clipboard', { value: { write: vi.fn(() => Promise.resolve()) }, configurable: true });
    canvasToPngFile.mockResolvedValue(new File(['x'], 'a.png', { type: 'image/png' }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete navigator.clipboard; canvasToPngFile.mockResolvedValue(null); });

  const NAMES = { it: ['Copia', 'Copiata'], en: ['Copy', 'Copied'] };
  const open = async (lang) => {
    await i18n.changeLanguage(lang);
    render(<ShareCardDialog open onClose={() => {}} stats={stats()} />);
    await screen.findByRole('button', { name: NAMES[lang][0] });
    await waitFor(() => expect(screen.getByRole('button', { name: NAMES[lang][0] }).disabled).toBe(false));
  };
  // Il clic e i due secondi: i timer finti solo da qui, dopo che la finestra è pronta
  const copy = async (lang) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.click(screen.getByRole('button', { name: NAMES[lang][0] }));
    await act(async () => { await Promise.resolve(); });
  };
  const announcement = () => screen.getByRole('status');

  it.each(['it', 'en'])('in %s il nome del pulsante resta quello di prima dopo il clic, e il testo è una parola sola', async (lang) => {
    await open(lang);
    const [idle, done] = NAMES[lang];
    const button = screen.getByRole('button', { name: idle });
    expect(button.textContent).toBe(idle);
    await copy(lang);
    expect(screen.getByRole('button', { name: idle })).toBe(button);
    expect(screen.queryByRole('button', { name: done })).toBeNull();
    expect(button.textContent).toBe(idle);
  });

  it.each(['it', 'en'])('in %s l\'icona diventa ✓ per due secondi e poi torna quella di copia', async (lang) => {
    await open(lang);
    const button = screen.getByRole('button', { name: NAMES[lang][0] });
    expect(button.querySelector('[data-testid="ContentCopyIcon"]')).not.toBeNull();
    expect(button.querySelector('[data-testid="CheckIcon"]')).toBeNull();
    await copy(lang);
    expect(button.querySelector('[data-testid="CheckIcon"]')).not.toBeNull();
    expect(button.querySelector('[data-testid="ContentCopyIcon"]')).toBeNull();
    act(() => { vi.advanceTimersByTime(2000); });
    expect(button.querySelector('[data-testid="ContentCopyIcon"]')).not.toBeNull();
    expect(button.querySelector('[data-testid="CheckIcon"]')).toBeNull();
  });

  it.each(['it', 'en'])('in %s una regione live nascosta alla vista annuncia «Copiata» per due secondi e poi si svuota', async (lang) => {
    await open(lang);
    const live = announcement();
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent).toBe('');
    // Fuori dal pulsante (non ne cambia il nome) e nascosta alla vista: fuori dal flusso, ritagliata, nessuna riga in più
    expect(live.closest('button')).toBeNull();
    expect(getComputedStyle(live).position).toBe('absolute');
    expect(ownRulesOf(live)).toContain('clip:rect(0 0 0 0)');
    await copy(lang);
    expect(announcement()).toBe(live);
    expect(live.textContent).toBe(NAMES[lang][1]);
    act(() => { vi.advanceTimersByTime(1999); });
    expect(live.textContent).toBe(NAMES[lang][1]);
    act(() => { vi.advanceTimersByTime(1); });
    expect(live.textContent).toBe('');
  });

  it.each(['it', 'en'])('in %s un secondo clic dopo 1000 ms annuncia di nuovo «Copiata», e la regione si svuota due secondi dopo l\'ultimo clic', async (lang) => {
    await open(lang);
    const live = announcement();
    const word = NAMES[lang][1];
    const records = [];
    const observer = new MutationObserver((rs) => records.push(...rs));
    observer.observe(live, { childList: true, subtree: true, characterData: true });
    const announced = () => records.splice(0).filter((r) => [...r.addedNodes].some((n) => n.textContent === word)).length;
    await copy(lang);
    expect(announced()).toBe(1);
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.click(screen.getByRole('button', { name: NAMES[lang][0] }));
    await act(async () => { await Promise.resolve(); });
    expect(announced()).toBe(1);
    expect(live.textContent).toBe(word);
    act(() => { vi.advanceTimersByTime(1999); });
    expect(live.textContent).toBe(word);
    act(() => { vi.advanceTimersByTime(1); });
    expect(live.textContent).toBe('');
    observer.disconnect();
  });
});
