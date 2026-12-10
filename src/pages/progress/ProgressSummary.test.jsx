// Riepilogo di «Progressi» con il testo al 200% (WCAG 1.4.4): i quattro contatori vanno a capo invece di uscire dalla card e il nome
// di un esercizio nel chip dei record si spezza. jsdom non fa il layout: si controlla il CSS scritto
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import ProgressSummary from './ProgressSummary';

const summary = (prs = []) => ({ improving: 1, stalled: 3, declining: 0, prs, allNew: false });
const show = (s) => render(
  <ThemeModeProvider><MemoryRouter><ProgressSummary summary={s} /></MemoryRouter></ThemeModeProvider>,
);

describe('ProgressSummary · testo al 200%', () => {
  it('i quattro contatori vanno a capo quando non stanno in una riga', () => {
    show(summary());
    const row = screen.getByText('In crescita').parentElement.parentElement;
    expect(row.children).toHaveLength(4);
    expect(getComputedStyle(row).flexWrap).toBe('wrap');
  });

  it('l\'etichetta di un contatore si spezza invece di uscire dalla card', () => {
    show(summary());
    const stat = screen.getByText('In crescita').parentElement;
    expect(getComputedStyle(screen.getByText('In crescita')).whiteSpace).toBe('normal');
    expect(getComputedStyle(stat).flexShrink).toBe('1');
  });

  it('il chip di un record con un nome lungo va a capo e cresce, a 100% resta alto 44', () => {
    show(summary([{ id: 7, name: 'Panca piana con manubri inclinata' }]));
    const chip = screen.getByRole('link', { name: /Panca piana con manubri inclinata/ });
    expect(getComputedStyle(chip).height).toBe('auto');
    expect(getComputedStyle(chip).minHeight).toBe('44px');
    expect(getComputedStyle(chip.querySelector('.MuiChip-label')).whiteSpace).toBe('normal');
  });
});
