// Tab al 200% (WCAG 1.4.4): con il testo grande le parole di tre o quattro tab non stanno in una riga e verrebbero spezzate.
// Sotto 16 rem di larghezza le tab vanno a capo come righe di pulsanti, senza scorrimento, e la riga attiva si segna con
// un filo sotto la tab (l'indicatore di MUI è calcolato per una riga sola). A 100% la riga non cambia. jsdom non fa il layout
// né valuta le query a contenitore: si legge il CSS scritto; la prova vera è la misura in browser.
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Tab, Tabs } from '@mui/material';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import { isInlineContainer } from '../test/containerCss';
import { INK_TABS } from './inkTabs';

const css = () => [...document.querySelectorAll('style')].map((el) => el.textContent).join('');
// Le dichiarazioni che la query a contenitore dà al selettore `.classe-radice <selettore>`
const narrowRule = (root, selector) => {
  const query = css().match(/@container \(max-width:\s*16rem\)\{(.*?)\}\}/gs) ?? [];
  const cls = [...root.classList].find((c) => query.join('').includes(`.${c} ${selector}`));
  if (!cls) return '';
  return query.join('').match(new RegExp(`\\.${cls} ${selector.replace(/[.[\]]/g, '\\$&')}\\{([^}]*)\\}`))?.[1] ?? '';
};

const mount = () => render(
  <ThemeModeProvider>
    <Tabs value={0} {...INK_TABS} aria-label="Sezioni">
      <Tab label="Esercizi" />
      <Tab label="Volume" />
      <Tab label="Corpo" />
    </Tabs>
  </ThemeModeProvider>,
);

describe('tab: testo ingrandito', () => {
  it('la riga delle tab è un contenitore sulla larghezza, così le sue regole seguono la dimensione del testo', () => {
    mount();
    expect(isInlineContainer(screen.getByRole('tablist').closest('.MuiTabs-root'))).toBe(true);
  });

  it('sotto 16 rem le tab vanno a capo e il filo sotto la tab attiva prende il posto dell\'indicatore', () => {
    mount();
    const root = screen.getByRole('tablist').closest('.MuiTabs-root');
    expect(narrowRule(root, '.MuiTabs-flexContainer')).toMatch(/flex-wrap:wrap/);
    expect(narrowRule(root, '.MuiTabs-indicator')).toMatch(/display:none/);
    expect(narrowRule(root, '.MuiTab-root.Mui-selected')).toMatch(/box-shadow:inset 0 -2px 0/);
  });
});
