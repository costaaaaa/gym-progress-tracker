// Recupero di Focus: con il testo al 200% (WCAG 1.4.4) le cifre non escono dallo schermo. jsdom non fa il layout: si controlla la
// struttura che permette di andare a capo, la prova vera è la misura in browser
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import RestTimerPhase from './RestTimerPhase';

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
