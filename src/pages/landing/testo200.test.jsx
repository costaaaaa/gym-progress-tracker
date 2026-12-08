// Landing e pagine di accesso con il testo al 200% (WCAG 1.4.4, 1.4.10): una colonna `1fr` ha come minimo il contenuto
// (`minmax(auto, 1fr)`): una parola lunga o un campo la allargano oltre la pagina. `minmax(0, 1fr)` la lascia restringersi.
// jsdom non fa il layout: si legge la regola xs scritta (min-width: 0 di MUI)
import { describe, it, expect, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { mediaStyle } from '../../test/mediaStyle';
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
