// Landing e pagine di accesso con il testo al 200% (WCAG 1.4.4, 1.4.10): una colonna `1fr` ha come minimo il contenuto
// (`minmax(auto, 1fr)`): una parola lunga o un campo la allargano oltre la pagina. `minmax(0, 1fr)` la lascia restringersi.
// jsdom non fa il layout: si legge la regola xs scritta (min-width: 0 di MUI)
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { mediaStyle } from '../../test/mediaStyle';
import { ownRulesOf } from '../../test/containerCss';
import Landing from './Landing';
import AuthLayout from '../../components/Auth/AuthLayout';

beforeEach(() => {
  // Movimento ridotto: le scene si mostrano ferme, senza GSAP
  window.matchMedia = (query) => ({
    matches: query.includes('prefers-reduced-motion'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
});

const xsColumns = (container) => [...container.querySelectorAll('*')]
  .map((el) => mediaStyle(el, 0)['grid-template-columns'])
  .filter(Boolean);

const inApp = (element) => <ThemeModeProvider><MemoryRouter>{element}</MemoryRouter></ThemeModeProvider>;

describe('colonne uniche su telefono', () => {
  it('landing: nessuna colonna `1fr` che si allarga con il contenuto', () => {
    const { container } = render(inApp(<Landing />));
    const columns = xsColumns(container);
    expect(columns.length).toBeGreaterThan(2);
    expect(columns).not.toContain('1fr');
  });

  it('registrazione e accesso: la griglia a una colonna può restringersi', () => {
    const { container } = render(inApp(<AuthLayout title="Registrati" side={{ title: 'a', text: 'b' }}><p>campi</p></AuthLayout>));
    const columns = xsColumns(container);
    expect(columns).toContain('minmax(0, 1fr)');
    expect(columns).not.toContain('1fr');
  });
});

// Le illustrazioni (il telefono finto, la scheda di allenamento, il grafico) sono disegni di una schermata: `aria-hidden`, a misura
// fissa come un'immagine. Il corpo del testo al loro interno non segue la dimensione del testo della pagina (un telefono ha uno
// schermo di 320 px): 16 px sul disegno e tutto il resto in em. Il testo vero della pagina, accanto, cresce con il testo
describe('illustrazioni a misura fissa', () => {
  it('ogni illustrazione ha il corpo in px e i suoi testi in em, nessuno in rem', () => {
    const { container } = render(inApp(<Landing />));
    const drawings = [...container.querySelectorAll('[aria-hidden="true"][data-ui]')];
    expect(drawings.length).toBe(4); // due telefoni (ferma), la scheda, il grafico
    drawings.forEach((drawing) => {
      expect(ownRulesOf(drawing)).toMatch(/font-size:16px/);
      // vale l'ultima dichiarazione: quella della variante di Typography (1 rem) è sovrascritta da quella dell'sx
      [drawing, ...drawing.querySelectorAll('*')].forEach((el) => expect(ownRulesOf(el).match(/font-size:[^;]+/g)?.at(-1) ?? '').not.toMatch(/rem/));
    });
  });
});

describe('scelta dell\'allenamento di ieri', () => {
  it('le etichette vanno a capo invece dei puntini e il pulsante cresce in altezza', () => {
    render(inApp(<Landing />));
    const label = screen.getByText('Petto e spalle');
    expect(getComputedStyle(label).whiteSpace).toBe('normal');
    expect(getComputedStyle(label).textOverflow).not.toBe('ellipsis');
    const chip = label.closest('.MuiChip-root');
    expect(getComputedStyle(chip).height).toBe('auto');
    expect(getComputedStyle(chip).minHeight).toBe('40px');
  });
});
