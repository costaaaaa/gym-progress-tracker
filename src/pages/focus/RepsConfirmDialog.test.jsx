// Conferma delle ripetizioni insolite del Focus con il testo al 200% (WCAG 1.4.4): il testo si spezza, i bottoni vanno a capo.
// jsdom non fa il layout: si controlla la struttura, la prova vera è la misura in browser
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import RepsConfirmDialog from './RepsConfirmDialog';
import { wrapsOnlyInNarrowContainer } from '../../test/dialogWrap';
import { isInlineContainer, containerRulesOf } from '../../test/containerCss';
import { expectXInHeader, expectXActsLikeCancel } from '../../test/closeX';

const noop = () => {};

describe('testo al 200%', () => {
  const renderDialog = async () => {
    await i18n.changeLanguage('it');
    render(<ThemeModeProvider><RepsConfirmDialog open reps="99" onClose={noop} onConfirm={noop} /></ThemeModeProvider>);
  };

  it('il titolo si spezza anche dentro una parola lunga', async () => {
    await renderDialog();
    const paper = screen.getByRole('dialog');
    expect(getComputedStyle(paper).overflowWrap).toBe('anywhere');
    expect(containerRulesOf(paper)).toEqual([]);
  });

  it('i due bottoni vanno a capo con la finestra stretta in rem (a 100% la riga non cambia), misurata sulla radice del dialogo', async () => {
    await renderDialog();
    const actions = screen.getByRole('button', { name: 'Correggi' }).parentElement;
    expect(actions.contains(screen.getByRole('button', { name: 'Sì, confermo' }))).toBe(true);
    expect(wrapsOnlyInNarrowContainer(actions)).toBe(true);
    expect(isInlineContainer(screen.getByRole('dialog').closest('.MuiDialog-root'))).toBe(true);
  });
});

describe('chiusura con la X', () => {
  const show = async (onClose = noop) => {
    await i18n.changeLanguage('it');
    render(<ThemeModeProvider><RepsConfirmDialog open reps="99" onClose={onClose} onConfirm={noop} /></ThemeModeProvider>);
    return screen.getByRole('dialog');
  };

  it('la X «Chiudi» è in testata, «Correggi» e «Sì, confermo» restano in fondo', async () => {
    expectXInHeader(await show(), ['Correggi', 'Sì, confermo']);
  });

  it('la X chiude come «Correggi» e non conferma', async () => {
    const onClose = vi.fn();
    expectXActsLikeCancel(await show(onClose), 'Correggi', onClose);
  });
});
