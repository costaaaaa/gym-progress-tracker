// Conferma d'uscita del Focus con il testo al 200% (WCAG 1.4.4): titolo e testo si spezzano, i bottoni vanno a capo.
// jsdom non fa il layout: si controlla la struttura, la prova vera è la misura in browser
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import QuitDialog from './QuitDialog';
import { wrapsOnlyInNarrowContainer, isInlineContainer } from '../../test/dialogWrap';
import { containerRulesOf } from '../../test/containerCss';

const noop = () => {};
const renderDialog = () => render(
  <ThemeModeProvider>
    <QuitDialog open onClose={noop} onConfirm={noop} title="Interrompere l'allenamento?" text="Hai completato 1 serie." stayLabel="Continua" exitLabel="Esci" />
  </ThemeModeProvider>
);

describe('testo al 200%', () => {
  it('titolo e testo si spezzano anche dentro una parola lunga, col trattino solo con la finestra stretta (19rem)', () => {
    renderDialog();
    const paper = screen.getByRole('dialog');
    expect(getComputedStyle(paper).overflowWrap).toBe('anywhere');
    expect(getComputedStyle(paper).hyphens).not.toBe('auto');
    expect(containerRulesOf(paper)).toEqual([{ query: '(max-width: 19rem)', body: expect.stringMatching(/(^|;)hyphens:auto;$/) }]);
  });

  it('i due bottoni vanno a capo con la finestra stretta in rem (a 100% la riga non cambia), misurata sulla radice del dialogo', () => {
    renderDialog();
    const actions = screen.getByRole('button', { name: 'Continua' }).parentElement;
    expect(actions.contains(screen.getByRole('button', { name: 'Esci' }))).toBe(true);
    expect(wrapsOnlyInNarrowContainer(actions)).toBe(true);
    expect(isInlineContainer(screen.getByRole('dialog').closest('.MuiDialog-root'))).toBe(true);
  });
});
