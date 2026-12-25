// Account, email e sicurezza con il testo al 200% (WCAG 1.4.4): il testo si spezza, i pulsanti vanno a capo con la finestra
// stretta (a 100% la riga non cambia). jsdom non fa il layout: si controlla il CSS scritto; la prova vera è la misura in browser
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { dialogReflows } from '../../test/dialogWrap';
import { isInlineContainer, ownRulesOf } from '../../test/containerCss';
import SettingDialog from '../../components/SettingDialog';
import ValueRow from './ValueRow';
import PasswordCard from './PasswordCard';
import ConsentCard from './ConsentCard';
import ChangeEmailDialog from '../../components/EmailVerification/ChangeEmailDialog';
import EmailConfirmDialog from '../../components/EmailVerification/EmailConfirmDialog';
import DeleteAccountDialog from '../../components/Account/DeleteAccountDialog';

const auth = { emailState: { verified: false, email: 'mario@example.com', pendingEmail: null, blocked: false }, refreshEmailState: vi.fn() };
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../utils/consent', () => ({
  getConsents: () => Promise.resolve({ health_data: { granted: true, version: '2026-11' } }),
  setConsent: () => Promise.resolve({}),
}));

const noop = () => {};
const inTheme = (element) => <ThemeModeProvider>{element}</ThemeModeProvider>;

describe('finestre di Account: il testo si spezza e i pulsanti vanno a capo', () => {
  it.each([
    ['impostazione (Annulla e Salva)', <SettingDialog open title="Obiettivo" onClose={noop} onSave={noop}><p>Il controllo</p></SettingDialog>],
    ['cambia indirizzo', <ChangeEmailDialog open onClose={noop} />],
    ['elimina account', <DeleteAccountDialog open onClose={noop} onDeleted={noop} />],
  ])('%s', (_name, element) => {
    render(inTheme(element));
    expect(dialogReflows({ grown: true })).toBe(true);
  });

  // Senza piede (la X «Chiudi» è in testata) non ci sono pulsanti da mandare a capo: resta il testo che si spezza e il titolo che va a
  // capo accanto alla X, che non si restringe
  it('impostazione (la X in testata, senza piede)', () => {
    render(inTheme(<SettingDialog open title="Unità di misura" onClose={noop}><p>Il controllo</p></SettingDialog>));
    const paper = screen.getByRole('dialog');
    expect(getComputedStyle(paper).overflowWrap).toBe('anywhere');
    expect(isInlineContainer(paper)).toBe(true);
    expect(paper.querySelector('.MuiDialogActions-root')).toBeNull();
    expect(getComputedStyle(screen.getByRole('heading')).minWidth).toBe('0px');
    expect(getComputedStyle(screen.getByRole('button', { name: 'Chiudi' })).flexShrink).toBe('0');
  });

  it('codice dell\'email: il testo si spezza (i pulsanti sono già in una riga che va a capo)', () => {
    render(inTheme(<EmailConfirmDialog open onClose={noop} onConfirmed={noop} />));
    const paper = screen.getByRole('dialog');
    expect(getComputedStyle(paper).overflowWrap).toBe('anywhere');
    expect(isInlineContainer(paper)).toBe(true);
    expect(getComputedStyle(screen.getByRole('button', { name: 'Più tardi' }).parentElement).flexWrap).toBe('wrap');
  });

  it('cambia password', () => {
    render(inTheme(<PasswordCard account={{ password_changed_at: null }} notify={noop} />));
    fireEvent.click(screen.getByRole('button', { name: 'Cambia password' }));
    expect(dialogReflows({ grown: true })).toBe(true);
  });

  it('revoca del consenso', async () => {
    render(inTheme(<ConsentCard username="mario" notify={noop} />));
    const toggle = screen.getByRole('checkbox');
    await waitFor(() => expect(toggle.disabled).toBe(false));
    fireEvent.click(toggle);
    expect(dialogReflows({ grown: true })).toBe(true);
  });

  // L'esito dello scaricamento sta nella finestra (regione status) e ne segue le regole: il testo si spezza, i pulsanti vanno a capo
  it('revoca del consenso con l\'esito dello scaricamento dentro la finestra', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, status: 200, json: async () => ({ success: true }) })));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      render(inTheme(<ConsentCard username="mario" notify={noop} />));
      const toggle = screen.getByRole('checkbox');
      await waitFor(() => expect(toggle.disabled).toBe(false));
      fireEvent.click(toggle);
      fireEvent.click(screen.getByRole('button', { name: 'Scarica prima i miei dati' }));
      await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Download completato con successo'));
      expect(screen.getByRole('dialog').contains(screen.getByRole('status'))).toBe(true);
      expect(dialogReflows({ grown: true })).toBe(true);
    } finally {
      delete URL.createObjectURL;
      delete URL.revokeObjectURL;
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });
});

describe('righe di Account: il testo si spezza', () => {
  it('il titolo di una riga con un titolo lungo va a capo invece di uscire', () => {
    render(inTheme(<ValueRow title="Obiettivo settimanale di allenamenti" value="3" onClick={noop} />));
    expect(getComputedStyle(screen.getByText('Obiettivo settimanale di allenamenti')).overflowWrap).toBe('anywhere');
  });

  it('un valore largo va sotto il titolo invece di schiacciarlo: la riga va a capo e il titolo ha una base minima in rem', () => {
    render(inTheme(<ValueRow title="Obiettivo settimanale" value="4 accesi su 4" onClick={noop} />));
    const row = screen.getByRole('button', { name: 'Obiettivo settimanale' });
    expect(ownRulesOf(row)).toMatch(/flex-wrap:wrap/);
    const titleBox = screen.getByText('Obiettivo settimanale').parentElement;
    expect(ownRulesOf(titleBox)).toMatch(/flex:1 1 4rem/);
    expect(ownRulesOf(screen.getByText('4 accesi su 4').parentElement)).toMatch(/margin-left:auto/);
  });

  it('un valore che non sta nemmeno da solo sotto il titolo (testo grande, 320 px) va a capo tra le parole invece di uscire', () => {
    render(inTheme(<ValueRow title="Email" value="Da confermare" onClick={noop} />));
    const value = screen.getByText('Da confermare');
    expect(getComputedStyle(value).whiteSpace).not.toBe('nowrap');
    expect(getComputedStyle(value).overflowWrap).toBe('normal');
    expect(ownRulesOf(value.parentElement)).not.toMatch(/flex-shrink:0/);
    expect(ownRulesOf(value.parentElement)).toMatch(/min-width:0/);
  });
});
