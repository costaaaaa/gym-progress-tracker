// «Aggiungi misurazioni»: la X «Chiudi» in testata vale «Annulla», i pulsanti in fondo restano.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { expectXInHeader, expectXActsLikeCancel } from '../../test/closeX';
import NewMeasurementDialog from './NewMeasurementDialog';

const show = (props = {}) => render(
  <ThemeModeProvider>
    <NewMeasurementDialog open onClose={() => {}} save={() => {}} onNotify={() => {}} weightUnit="kg" {...props} />
  </ThemeModeProvider>,
);

describe('NewMeasurementDialog', () => {
  it('la X «Chiudi» è in testata, «Annulla» e «Salva» restano in fondo', () => {
    show();
    expectXInHeader(screen.getByRole('dialog'), ['Annulla', 'Salva']);
  });

  it('la X chiude come «Annulla» e non salva', () => {
    const onClose = vi.fn();
    const save = vi.fn();
    show({ onClose, save });
    expectXActsLikeCancel(screen.getByRole('dialog'), 'Annulla', onClose);
    expect(save).not.toHaveBeenCalled();
  });
});
