// Conferma d'uscita del Focus con il testo al 200% (WCAG 1.4.4): titolo e testo si spezzano, i bottoni vanno a capo.
// jsdom non fa il layout: si controlla la struttura, la prova vera è la misura in browser
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import QuitDialog from './QuitDialog';
import { wrapsOnlyInNarrowContainer } from '../../test/dialogWrap';
import { isInlineContainer, containerRulesOf } from '../../test/containerCss';
import { expectXInHeader, expectXActsLikeCancel } from '../../test/closeX';

const noop = () => {};
const renderDialog = () => render(
  <ThemeModeProvider>
    <QuitDialog open onClose={noop} onConfirm={noop} title="Interrompere l'allenamento?" text="Hai completato 1 serie." stayLabel="Continua" exitLabel="Esci" />
  </ThemeModeProvider>
);

describe('testo al 200%', () => {
  it('titolo e testo si spezzano anche dentro una parola lunga', () => {
    renderDialog();
    const paper = screen.getByRole('dialog');
    expect(getComputedStyle(paper).overflowWrap).toBe('anywhere');
    expect(containerRulesOf(paper)).toEqual([]);
  });

  it('i due bottoni vanno a capo con la finestra stretta in rem (a 100% la riga non cambia), misurata sulla radice del dialogo', () => {
    renderDialog();
    const actions = screen.getByRole('button', { name: 'Continua' }).parentElement;
    expect(actions.contains(screen.getByRole('button', { name: 'Esci' }))).toBe(true);
    expect(wrapsOnlyInNarrowContainer(actions)).toBe(true);
    expect(isInlineContainer(screen.getByRole('dialog').closest('.MuiDialog-root'))).toBe(true);
  });
});

describe('chiusura con la X', () => {
  it('la X «Chiudi» è in testata, «Continua» e «Esci» restano in fondo', () => {
    renderDialog();
    expectXInHeader(screen.getByRole('dialog'), ['Continua', 'Esci']);
  });

  it('la X chiude come «Continua» e non esce', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    render(
      <ThemeModeProvider>
        <QuitDialog open onClose={onClose} onConfirm={onConfirm} title="Interrompere l'allenamento?" text="Hai completato 1 serie." stayLabel="Continua" exitLabel="Esci" />
      </ThemeModeProvider>
    );
    expectXActsLikeCancel(screen.getByRole('dialog'), 'Continua', onClose);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
