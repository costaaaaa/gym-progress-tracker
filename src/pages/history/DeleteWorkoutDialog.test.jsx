// Conferma dell'eliminazione di un allenamento: la X «Chiudi» in testata vale «Annulla», i pulsanti in fondo restano.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { expectXInHeader, expectXActsLikeCancel } from '../../test/closeX';
import DeleteWorkoutDialog from './DeleteWorkoutDialog';

const show = (props = {}) => render(
  <ThemeModeProvider>
    <DeleteWorkoutDialog workout={{ id: 1 }} onClose={() => {}} onConfirm={() => {}} previewDelete={() => Promise.resolve(null)} showLevels={false} weightUnit="kg" {...props} />
  </ThemeModeProvider>,
);

describe('DeleteWorkoutDialog', () => {
  it('la X «Chiudi» è in testata, «Annulla» e «Elimina» restano in fondo', () => {
    show();
    expectXInHeader(screen.getByRole('dialog'), ['Annulla', 'Elimina']);
  });

  it('la X chiude come «Annulla» e non elimina', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    show({ onClose, onConfirm });
    expectXActsLikeCancel(screen.getByRole('dialog'), 'Annulla', onClose);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
