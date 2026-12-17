// La finestra del codice dell'email: la X «Chiudi» in testata fa quello che fa «Più tardi» (che resta accanto a «Conferma»).
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import EmailConfirmDialog from './EmailConfirmDialog';
import { expectXInHeader, expectXActsLikeCancel, DISMISS_GESTURES } from '../../test/closeX';

const auth = { emailState: { verified: false, email: 'mario@example.com', pendingEmail: null, blocked: false }, refreshEmailState: vi.fn() };
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth }));

const mount = () => {
  const onClose = vi.fn();
  render(<EmailConfirmDialog open onClose={onClose} onConfirmed={() => {}} />);
  return { onClose };
};
const dialogEl = () => screen.getByRole('dialog');

describe('EmailConfirmDialog', () => {
  it('la X «Chiudi» è in testata, «Più tardi» resta accanto a «Conferma» e il titolo è un\'intestazione di livello 2', () => {
    mount();
    expectXInHeader(dialogEl());
    expect(within(dialogEl()).getByRole('button', { name: 'Più tardi' })).toBeTruthy();
    expect(within(dialogEl()).getByRole('button', { name: 'Conferma' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Conferma la tua email' })).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Conferma la tua email' })).toBeTruthy();
  });

  it('la X chiude come «Più tardi»', () => {
    const { onClose } = mount();
    expectXActsLikeCancel(dialogEl(), 'Più tardi', onClose);
  });

  it.each(DISMISS_GESTURES)('%s chiude come «Più tardi»', (_route, dismiss) => {
    const { onClose } = mount();
    dismiss(dialogEl());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
