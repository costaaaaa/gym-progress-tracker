import { useState } from 'react';
import { expect } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ThemeModeProvider } from '../context/ThemeModeContext';

// Una pagina con il pulsante «Apri» e la finestra (`renderDialog({ open, onClose })` la disegna): il pulsante ha il fuoco, apre la
// finestra, la X «Chiudi» la chiude e il fuoco deve tornare ad «Apri», come con Esc
export const expectFocusReturnsToOpenerOnClose = async (renderDialog) => {
  const Page = () => {
    const [open, setOpen] = useState(false);
    return (
      <ThemeModeProvider>
        <button type="button" onClick={() => setOpen(true)}>Apri</button>
        {renderDialog({ open, onClose: () => setOpen(false) })}
      </ThemeModeProvider>
    );
  };
  render(<Page />);
  const opener = screen.getByRole('button', { name: 'Apri' });
  opener.focus();
  fireEvent.click(opener);
  fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(opener);
};
