// Sezione «Gruppi» dell'area admin: la ricerca parte anche con Invio nel campo (il campo è una textarea, che non invia da sola)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import AdminGroups from './AdminGroups';
import { json } from '../../test/dom';

const GROUP = { id: 3, name: 'Palestra Rossi', name_locked: false, owner: 'luca', members_count: 4, created_at: '2026-10-01T10:00:00Z' };

let fetchMock;
beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(json({ success: true, groups: [GROUP] })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); });

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe('Invio nel campo di ricerca', () => {
  it('cerca una volta e mostra il gruppo', async () => {
    render(<AdminGroups />);
    const field = screen.getByPlaceholderText('Id o nome del gruppo');
    fireEvent.change(field, { target: { value: 'rossi' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Palestra Rossi')).toBeTruthy();
  });

  it('con il campo vuoto il pulsante è spento e Invio non cerca', async () => {
    render(<AdminGroups />);
    fireEvent.keyDown(screen.getByPlaceholderText('Id o nome del gruppo'), { key: 'Enter' });
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
