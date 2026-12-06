// Conferma delle ripetizioni insolite del Focus con il testo al 200% (WCAG 1.4.4): il testo si spezza, i bottoni vanno a capo.
// jsdom non fa il layout: si controlla la struttura, la prova vera è la misura in browser
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import RepsConfirmDialog from './RepsConfirmDialog';
import { wrapsOnlyInNarrowContainer, isInlineContainer } from '../../test/dialogWrap';
import { containerRulesOf } from '../../test/containerCss';

const noop = () => {};

describe('testo al 200%', () => {
  const renderDialog = async () => {
    await i18n.changeLanguage('it');
    render(<ThemeModeProvider><RepsConfirmDialog open reps="99" onClose={noop} onConfirm={noop} /></ThemeModeProvider>);
  };

  it('il titolo si spezza anche dentro una parola lunga, col trattino solo con la finestra stretta (19rem)', async () => {
    await renderDialog();
    const paper = screen.getByRole('dialog');
    expect(getComputedStyle(paper).overflowWrap).toBe('anywhere');
    expect(containerRulesOf(paper)).toEqual([{ query: '(max-width: 19rem)', body: expect.stringMatching(/(^|;)hyphens:auto;$/) }]);
  });

  it('i due bottoni vanno a capo con la finestra stretta in rem (a 100% la riga non cambia), misurata sulla radice del dialogo', async () => {
    await renderDialog();
    const actions = screen.getByRole('button', { name: 'Correggi' }).parentElement;
    expect(actions.contains(screen.getByRole('button', { name: 'Sì, confermo' }))).toBe(true);
    expect(wrapsOnlyInNarrowContainer(actions)).toBe(true);
    expect(isInlineContainer(screen.getByRole('dialog').closest('.MuiDialog-root'))).toBe(true);
  });
});
