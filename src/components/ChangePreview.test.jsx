// Le righe dell'anteprima di «Elimina allenamento» e «Cambia data»: XP, streak, traguardi, e la riga di quando l'anteprima non è arrivata.
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ChangePreview from './ChangePreview';

const show = (props) => render(<ChangePreview showLevels weightUnit="kg" {...props} />);
const texts = (container) => [...container.querySelectorAll('p')].map((p) => p.textContent);

describe('anteprima di un\'eliminazione (xp_removed)', () => {
  it('XP persi, streak e traguardi persi, in questo ordine', () => {
    const { container } = show({ preview: { success: true, xp_removed: 40, streak_before: 3, streak_after: 2, achievements_removed: ['strength_100'] } });
    expect(texts(container)).toEqual(['Perderai 40 XP.', 'Lo streak passa da 3 a 2 settimane.', 'Perderai il traguardo «100 kg in un esercizio».']);
  });

  it('niente XP persi se sono 0, niente streak se non cambia', () => {
    const { container } = show({ preview: { success: true, xp_removed: 0, streak_before: 3, streak_after: 3, achievements_removed: [] } });
    expect(container.firstChild).toBeNull();
  });
});

describe('anteprima di uno spostamento (xp_delta)', () => {
  it('XP guadagnati, streak, traguardi sbloccati e poi persi', () => {
    const { container } = show({
      preview: { success: true, xp_delta: 40, streak_before: 1, streak_after: 2, achievements_unlocked: ['strength_100'], achievements_removed: ['strength_140'] },
    });
    expect(texts(container)).toEqual([
      'Guadagnerai 40 XP.', 'Lo streak passa da 1 a 2 settimane.', 'Sbloccherai il traguardo «100 kg in un esercizio».', 'Perderai il traguardo «140 kg in un esercizio».',
    ]);
  });

  it('XP negativi: si perdono, col numero senza segno', () => {
    const { container } = show({ preview: { success: true, xp_delta: -25, streak_before: 2, streak_after: 2 } });
    expect(texts(container)).toEqual(['Perderai 25 XP.']);
  });

  it('i traguardi seguono l\'unità dell\'utente', () => {
    const { container } = show({ weightUnit: 'lb', preview: { success: true, xp_delta: 0, streak_before: 1, streak_after: 1, achievements_unlocked: ['strength_100'] } });
    expect(texts(container)).toEqual(['Sbloccherai il traguardo «220 lb in un esercizio».']);
  });

  it('nessuna differenza: niente da mostrare', () => {
    const { container } = show({ preview: { success: true, xp_delta: 0, streak_before: 1, streak_after: 1, achievements_unlocked: [], achievements_removed: [] } });
    expect(container.firstChild).toBeNull();
  });
});

describe('anteprima non arrivata', () => {
  it('con «fallita» c\'è solo la riga del fallimento, anche se c\'è un\'anteprima vecchia', () => {
    const { container } = show({ failed: true, preview: { success: true, xp_delta: 40, streak_before: 1, streak_after: 2 } });
    expect(texts(container)).toEqual(['Non è stato possibile calcolare l\'effetto su XP e streak.']);
  });

  it('senza anteprima e senza «fallita» non c\'è niente', () => {
    const { container } = show({});
    expect(container.firstChild).toBeNull();
  });
});

describe('modulo Livelli non attivo', () => {
  it('nessuna riga, nemmeno quella del fallimento', () => {
    const { container, rerender } = render(<ChangePreview showLevels={false} weightUnit="kg" preview={{ success: true, xp_delta: 40, streak_before: 1, streak_after: 2 }} />);
    expect(container.firstChild).toBeNull();
    rerender(<ChangePreview showLevels={false} weightUnit="kg" failed />);
    expect(container.firstChild).toBeNull();
  });
});

describe('aspetto', () => {
  it('le righe sono a testo normale (16 px) e distano 4 px una dall\'altra', () => {
    show({ preview: { success: true, xp_delta: 40, streak_before: 1, streak_after: 2 } });
    const [first, second] = [screen.getByText('Guadagnerai 40 XP.'), screen.getByText(/Lo streak passa da 1 a 2/)];
    expect(getComputedStyle(first).fontSize).toBe('16px');
    expect(getComputedStyle(second).fontSize).toBe('16px');
    expect(getComputedStyle(second).marginTop).toBe('4px');
  });

  it('la distanza da ciò che sta sopra la decide chi lo usa, con `sx`', () => {
    const { container } = show({ failed: true, sx: { mt: 1.5 } });
    expect(getComputedStyle(container.firstChild).marginTop).toBe('12px');
  });
});
