// Conferma delle ripetizioni insolite: il testo non cambia mentre la finestra si chiude.
// Chi la usa svuota il campo delle ripetizioni nello stesso momento in cui la chiude (serie registrata: il campo riparte vuoto),
// e per la durata della chiusura il titolo non deve ricalcolarsi su un campo vuoto («Confermi NaN ripetizioni?»)
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import i18n from '../i18n';
import RepsConfirmDialog from './RepsConfirmDialog';

const noop = () => {};
const Dialog = (props) => <ThemeModeProvider><RepsConfirmDialog onClose={noop} onConfirm={noop} {...props} /></ThemeModeProvider>;

describe('titolo durante la chiusura', () => {
  it('aperta, dice le ripetizioni scritte', async () => {
    await i18n.changeLanguage('it');
    render(<Dialog open reps="150" />);
    expect(screen.getByRole('dialog').textContent).toContain('Confermi 150 ripetizioni?');
  });

  it('chiusa con il campo svuotato nello stesso render, il titolo resta quello di prima finché la finestra è sullo schermo', async () => {
    await i18n.changeLanguage('it');
    const { rerender } = render(<Dialog open reps="150" />);
    rerender(<Dialog open={false} reps="" />);
    // La finestra è ancora nel DOM (dura la dissolvenza di uscita)
    const dialog = screen.getByRole('dialog', { hidden: true });
    expect(dialog.textContent).toContain('Confermi 150 ripetizioni?');
    expect(dialog.textContent).not.toContain('NaN');
  });

  it('riaperta con altre ripetizioni, mostra quelle nuove', async () => {
    await i18n.changeLanguage('it');
    const { rerender } = render(<Dialog open reps="150" />);
    rerender(<Dialog open={false} reps="" />);
    rerender(<Dialog open reps="300" />);
    expect(screen.getByRole('dialog').textContent).toContain('Confermi 300 ripetizioni?');
  });
});
