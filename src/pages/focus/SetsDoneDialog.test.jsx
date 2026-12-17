// Finestra «Serie fatte» del Focus: la X «Chiudi» in testata (niente pulsanti in fondo) e il testo al 200% (WCAG 1.4.4): niente
// scorrimento orizzontale, le righe vanno a capo. jsdom non fa il layout: si controlla la struttura, la prova vera è la misura in browser
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import SetsDoneDialog from './SetsDoneDialog';
import { isInlineContainer, containerRulesOf } from '../../test/containerCss';

const noop = () => {};
const exercise = { id: 1, exercise_name: 'Trazioni', planned_sets: [{ kind: 'working', reps_min: 8, reps_max: 8, to_failure: false, intensity_technique: null }] };

describe('testo al 200%', () => {
  const renderDialog = async () => {
    await i18n.changeLanguage('it');
    render(
      <ThemeModeProvider>
        <SetsDoneDialog open onClose={noop} exercise={exercise} weightUnit="kg" techniqueOn onEditSet={noop}
          sets={[{ setNumber: 1, weight: 62.5, reps: 8, intensity_technique: 'rest_pause', is_warmup: false }]} />
      </ThemeModeProvider>
    );
  };

  it('titolo, testo e valori si spezzano anche dentro una parola lunga', async () => {
    await renderDialog();
    const paper = screen.getByRole('dialog');
    expect(getComputedStyle(paper).overflowWrap).toBe('anywhere');
    // Nessun contenitore: non ci sono pulsanti in fondo che vadano a capo
    expect(isInlineContainer(paper)).toBe(false);
  });

  it('nome della serie e valori stanno in una riga che va a capo: i valori restano a destra', async () => {
    await renderDialog();
    const row = screen.getByRole('button', { name: /62,5/ });
    expect(getComputedStyle(row).flexWrap).toBe('wrap');
    const values = screen.getByText(/62,5/).parentElement;
    expect(getComputedStyle(values).marginLeft).toBe('auto');
  });

  it('il modulo di correzione: i campi e i bottoni vanno a capo, le tecniche scendono a una colonna con il testo ingrandito', async () => {
    await renderDialog();
    fireEvent.click(screen.getByRole('button', { name: /62,5/ }));
    const form = screen.getByRole('group', { name: /Serie/ });
    const weight = screen.getByLabelText(/Peso/);
    const fieldsRow = weight.closest('.MuiFormControl-root').parentElement;
    expect(getComputedStyle(fieldsRow).flexWrap).toBe('wrap');
    expect(getComputedStyle(weight.closest('.MuiFormControl-root')).minWidth).toBe('0px');
    const actions = screen.getByRole('button', { name: 'Salva' }).parentElement;
    expect(getComputedStyle(actions).flexWrap).toBe('wrap');
    const techniques = within(form).getByRole('group', { name: 'Tecnica di intensità' });
    // Due colonne a 100% (nella finestra a 320 px quattro non ci stanno), una sola quando il testo ingrandito non lascia posto a due:
    // la regola sta sulla riga delle tecniche e il suo contenitore è l'elemento che la avvolge
    expect(getComputedStyle(techniques).gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))');
    expect(isInlineContainer(techniques.parentElement)).toBe(true);
    expect(containerRulesOf(techniques)).toEqual([
      { query: '(max-width: calc(12rem + 6px - 0.01px))', body: 'grid-template-columns:repeat(1, minmax(0, 1fr));' },
    ]);
  });
});

describe('chiusura', () => {
  const SET = { setNumber: 1, weight: 62.5, reps: 8, intensity_technique: null, is_warmup: false };
  const show = ({ onClose = noop, onEditSet = noop, startEditing, sets = [SET] } = {}) => {
    localStorage.setItem('themeMode', 'light');
    return render(
      <ThemeModeProvider>
        <SetsDoneDialog open onClose={onClose} exercise={exercise} weightUnit="kg" techniqueOn onEditSet={onEditSet}
          startEditing={startEditing} sets={sets} />
      </ThemeModeProvider>
    );
  };
  const closeButton = () => screen.getByRole('button', { name: 'Chiudi' });

  it('«Chiudi» è la X in testata, da 44 px, fuori dal titolo che dà il nome alla finestra; in fondo non c\'è la riga dei pulsanti', () => {
    show();
    const dialog = screen.getByRole('dialog', { name: 'Serie fatte' });
    expect(getComputedStyle(closeButton()).height).toBe('44px');
    expect(within(dialog).getByRole('heading', { name: 'Serie fatte' }).contains(closeButton())).toBe(false);
    expect(dialog.querySelector('.MuiDialogActions-root')).toBeNull();
    expect(within(dialog).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? 'riga')).toEqual(['Chiudi', 'riga']);
  });

  it.each([
    ['la X', () => fireEvent.click(closeButton())],
    ['Esc', () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })],
    ['il clic fuori', () => fireEvent.click(document.querySelector('.MuiBackdrop-root'))],
  ])('%s chiama onClose', (_name, act) => {
    const onClose = vi.fn();
    show({ onClose });
    act();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('con una serie in correzione il titolo e la X restano: la X chiude la finestra, come Esc', () => {
    const onClose = vi.fn();
    show({ onClose, startEditing: 1 });
    expect(screen.getByRole('group', { name: /Serie/ })).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Serie fatte' })).toBeTruthy();
    fireEvent.click(closeButton());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('con la correzione in attesa del server la X è aria-disabled, non disabled, e non chiude (neppure Esc e il clic fuori)', () => {
    const onClose = vi.fn();
    show({ onClose, startEditing: 1, onEditSet: () => new Promise(() => {}) });
    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    expect(closeButton().disabled).toBe(false);
    expect(closeButton().getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(closeButton());
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    fireEvent.click(document.querySelector('.MuiBackdrop-root'));
    expect(onClose).not.toHaveBeenCalled();
  });
});
