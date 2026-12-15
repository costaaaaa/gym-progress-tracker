import { describe, it, expect } from 'vitest';
import {
  PLATES_BY_UNIT, DEFAULT_PLATES, CATALOG_BARS, DEFAULT_BAR_WEIGHTS, BAR_MAX, CUSTOM_MAX, CUSTOM_NAME_MAX,
  platesPerSide, readPlateSetup, writePlateSetup, convertBarWeight, parseBarWeight, cleanBarName, nextCustomId,
  barExists, exerciseBar, plateGroups, plateChange, planLoads,
} from './plates';

// Dischi attivi all'inizio e bilanciere olimpico, ognuno nella sua unità
const KG = DEFAULT_PLATES.kg;
const LB = DEFAULT_PLATES.lb;
const KG_WITH_25 = [25, ...KG];

describe('platesPerSide: calcolo dei dischi per lato', () => {
  // [peso totale, bilanciere, dischi attivi, dischi per lato dal più grande, quanto manca al peso scritto]
  const CASES = [
    // kg, olimpico da 20
    [100, 20, KG, [20, 20], 0],
    [60, 20, KG, [20], 0],
    [62.5, 20, KG, [20, 1.25], 0],
    [102.5, 20, KG, [20, 20, 1.25], 0],
    [85, 20, KG, [20, 10, 2.5], 0],
    [140, 20, KG, [20, 20, 20], 0],
    [27.5, 20, KG, [2.5, 1.25], 0],
    // kg non componibili: il più vicino sotto e quanto manca
    [61, 20, KG, [20], 1],
    [62, 20, KG, [20], 2],
    [60.3, 20, KG, [20], 0.3],
    [62.6, 20, KG, [20, 1.25], 0.1],
    [20.5, 20, KG, [], 0.5],
    // lb, olimpico da 45
    [135, 45, LB, [45], 0],
    [225, 45, LB, [45, 45], 0],
    [185, 45, LB, [45, 25], 0],
    [100, 45, LB, [25, 2.5], 0],
    [137.5, 45, LB, [45], 2.5],
    [47, 45, LB, [], 2],
    // senza bilanciere (0): i dischi sono tutto il peso
    [50, 0, KG_WITH_25, [25], 0],
    [2.5, 0, KG, [1.25], 0],
    [0.5, 0, KG, [], 0.5],
    // altri bilancieri
    [40, 10, KG, [15], 0],
    [60, 25, KG, [15, 2.5], 0],
  ];

  it.each(CASES)('%s con bilanciere da %s: per lato %j, manca %s', (weight, bar, plates, perSide, missing) => {
    const result = platesPerSide(weight, bar, plates);
    expect(result.plates).toEqual(perSide);
    expect(result.missing).toBe(missing);
  });

  it('peso uguale al bilanciere: solo bilanciere', () => {
    expect(platesPerSide(20, 20, KG)).toEqual({ status: 'bar_only', plates: [], missing: 0 });
    expect(platesPerSide(45, 45, LB)).toEqual({ status: 'bar_only', plates: [], missing: 0 });
  });

  it('peso sotto il bilanciere: meno del bilanciere', () => {
    expect(platesPerSide(15, 20, KG)).toEqual({ status: 'below_bar', plates: [], missing: 0 });
    expect(platesPerSide(0, 20, KG).status).toBe('below_bar');
  });

  it('con i dischi in uso lo stato è «plates»', () => {
    expect(platesPerSide(60, 20, KG).status).toBe('plates');
    expect(platesPerSide(61, 20, KG).status).toBe('plates');
  });

  it('un peso che non si carica nemmeno col disco più piccolo resta «solo bilanciere» e dice quanto manca', () => {
    expect(platesPerSide(21, 20, KG)).toEqual({ status: 'bar_only', plates: [], missing: 1 });
  });

  it('senza dischi attivi non si carica nulla', () => {
    expect(platesPerSide(60, 20, [])).toEqual({ status: 'bar_only', plates: [], missing: 40 });
  });

  it('bilanciere a 0 e peso 0: solo bilanciere', () => {
    expect(platesPerSide(0, 0, KG)).toEqual({ status: 'bar_only', plates: [], missing: 0 });
  });

  it('il totale più alto che non supera il peso, anche quando il disco più grande non basta: 2 e 1,25 per 2,5 kg per lato', () => {
    // Prendere sempre il disco più grande che entra darebbe 2 e «manca 1 kg»
    expect(platesPerSide(25, 20, [2, 1.25])).toEqual({ status: 'plates', plates: [1.25, 1.25], missing: 0 });
    expect(platesPerSide(26.5, 20, [2, 1.25])).toEqual({ status: 'plates', plates: [2, 1.25], missing: 0 });
  });

  it('a parità di totale vincono i dischi più grandi', () => {
    expect(platesPerSide(30, 20, [5, 2.5]).plates).toEqual([5]);
    expect(platesPerSide(80, 20, [20, 10]).plates).toEqual([20, 10]);
    expect(platesPerSide(26.5, 20, [2, 1.25, 1]).plates).toEqual([2, 1.25]);
  });

  it('i dischi attivi si usano in qualunque ordine arrivino', () => {
    expect(platesPerSide(100, 20, [1.25, 20, 5]).plates).toEqual([20, 20]);
  });

  it('un disco spento non si usa', () => {
    expect(platesPerSide(100, 20, [15, 10, 5]).plates).toEqual([15, 15, 10]);
  });

  it('un peso che non è un numero non ha risultato', () => {
    expect(platesPerSide(NaN, 20, KG)).toBeNull();
    expect(platesPerSide(null, 20, KG)).toBeNull();
  });

  it('un peso oltre il tetto del calcolo non ha risultato, uguale per kg e lb', () => {
    // Il tetto è uno solo, il più alto tra le due unità (2204,5): 1000 si calcola anche chiedendo i dischi in kg
    expect(platesPerSide(999.99, 20, KG)).not.toBeNull();
    expect(platesPerSide(1000, 20, KG)).not.toBeNull();
    expect(platesPerSide(1500, 45, LB)).not.toBeNull();
    expect(platesPerSide(2204.5, 45, LB)).not.toBeNull();
    expect(platesPerSide(2204.75, 45, LB)).toBeNull();
    expect(platesPerSide(2204.75, 20, KG)).toBeNull();
  });

  it('un numero enorme esce subito, senza allocare né lanciare', () => {
    expect(platesPerSide(1e10, 20, KG)).toBeNull();
    expect(platesPerSide(5e7, 20, KG)).toBeNull();
    expect(platesPerSide(1e300, 20, KG)).toBeNull();
    expect(platesPerSide(Infinity, 20, KG)).toBeNull();
  });

  it('un peso del bilanciere che non è un numero finito non ha risultato (e non resta nel ciclo)', () => {
    expect(platesPerSide(100, NaN, KG)).toBeNull();
    expect(platesPerSide(100, undefined, KG)).toBeNull();
    expect(platesPerSide(100, null, KG)).toBeNull();
    expect(platesPerSide(100, '20', KG)).toBeNull();
    expect(platesPerSide(100, Infinity, KG)).toBeNull();
  }, 500);

  it('dischi {25, 20, 15} con 30 per lato: 15 e 15', () => {
    // Il disco più grande che entra (25) lascerebbe 5 kg che non si caricano
    expect(platesPerSide(80, 20, [25, 20, 15])).toEqual({ status: 'plates', plates: [15, 15], missing: 0 });
  });

  it('220,25 lb con i dischi predefiniti: 45, 35, 5 e 2,5 per lato, manca 0,25', () => {
    expect(platesPerSide(220.25, 45, LB)).toEqual({ status: 'plates', plates: [45, 35, 5, 2.5], missing: 0.25 });
  });
});

describe('dati fissi', () => {
  it('dischi ammessi e attivi all\'inizio', () => {
    expect(PLATES_BY_UNIT.kg).toEqual([25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5]);
    expect(PLATES_BY_UNIT.lb).toEqual([55, 45, 35, 25, 10, 5, 2.5, 1.25]);
    expect(DEFAULT_PLATES.kg).toEqual([20, 15, 10, 5, 2.5, 1.25]);
    expect(DEFAULT_PLATES.lb).toEqual([45, 35, 25, 10, 5, 2.5]);
  });

  it('bilancieri del catalogo, nell\'ordine, con kg e lb propri', () => {
    expect(CATALOG_BARS).toEqual(['olympic', 'olympic_light', 'ez', 'trap', 'smith', 'none']);
    expect(DEFAULT_BAR_WEIGHTS.kg).toEqual({ olympic: 20, olympic_light: 15, ez: 10, trap: 25, smith: 15, none: 0 });
    expect(DEFAULT_BAR_WEIGHTS.lb).toEqual({ olympic: 45, olympic_light: 35, ez: 25, trap: 55, smith: 35, none: 0 });
  });

  it('limiti come quelli del server', () => {
    expect(BAR_MAX).toEqual({ kg: 50, lb: 110 });
    expect(CUSTOM_MAX).toBe(4);
    expect(CUSTOM_NAME_MAX).toBe(30);
  });
});

describe('readPlateSetup', () => {
  it('senza preferenze (null) tutto è predefinito, in kg e in lb', () => {
    const kg = readPlateSetup(null, 'kg');
    expect(kg.plates).toEqual([20, 15, 10, 5, 2.5, 1.25]);
    expect(kg.bars).toEqual([
      { key: 'olympic', custom: false, weight: 20 },
      { key: 'olympic_light', custom: false, weight: 15 },
      { key: 'ez', custom: false, weight: 10 },
      { key: 'trap', custom: false, weight: 25 },
      { key: 'smith', custom: false, weight: 15 },
      { key: 'none', custom: false, weight: 0 },
    ]);
    const lb = readPlateSetup(null, 'lb');
    expect(lb.plates).toEqual([45, 35, 25, 10, 5, 2.5]);
    expect(lb.bars.map((b) => b.weight)).toEqual([45, 35, 25, 55, 35, 0]);
  });

  it('le differenze salvate vincono sui predefiniti, ogni unità per conto suo', () => {
    const setup = {
      kg: { plates: [25, 20, 5, 2], bars: { ez: 12, c1: 8 } },
      lb: { plates: [45, 10], bars: { olympic: 44 } },
      custom: [{ id: 'c1', name: 'Bilanciere di casa' }],
    };
    const kg = readPlateSetup(setup, 'kg');
    expect(kg.plates).toEqual([25, 20, 5, 2]);
    expect(kg.bars.find((b) => b.key === 'ez').weight).toBe(12);
    expect(kg.bars.find((b) => b.key === 'olympic').weight).toBe(20);
    expect(kg.bars.at(-1)).toEqual({ key: 'c1', custom: true, name: 'Bilanciere di casa', weight: 8, converted: false });
    const lb = readPlateSetup(setup, 'lb');
    expect(lb.plates).toEqual([45, 10]);
    expect(lb.bars.find((b) => b.key === 'olympic').weight).toBe(44);
    expect(lb.bars.find((b) => b.key === 'ez').weight).toBe(25);
  });

  it('un personalizzato col peso solo nell\'altra unità si mostra convertito, al quarto di unità', () => {
    const setup = { kg: { bars: { c1: 8 } }, custom: [{ id: 'c1', name: 'Casa' }] };
    // 8 kg = 17,637 lb: il quarto più vicino è 17,75
    expect(readPlateSetup(setup, 'lb').bars.at(-1)).toEqual({ key: 'c1', custom: true, name: 'Casa', weight: 17.75, converted: true });
    const back = { lb: { bars: { c1: 35 } }, custom: [{ id: 'c1', name: 'Casa' }] };
    // 35 lb = 15,876 kg: 16
    expect(readPlateSetup(back, 'kg').bars.at(-1)).toMatchObject({ weight: 16, converted: true });
  });

  it('un personalizzato convertito non esce dai limiti dell\'unità', () => {
    expect(convertBarWeight(50, 'kg', 'lb')).toBe(110);
    expect(convertBarWeight(110, 'lb', 'kg')).toBe(50);
    expect(convertBarWeight(0.25, 'kg', 'lb')).toBe(0.5);
    expect(convertBarWeight(0.25, 'lb', 'kg')).toBe(0.25);
  });

  it('i personalizzati restano nell\'ordine salvato', () => {
    const setup = { kg: { bars: { c1: 8, c3: 9 } }, custom: [{ id: 'c3', name: 'Tre' }, { id: 'c1', name: 'Uno' }] };
    expect(readPlateSetup(setup, 'kg').bars.slice(6).map((b) => b.key)).toEqual(['c3', 'c1']);
  });
});

describe('writePlateSetup', () => {
  it('tutto predefinito: null', () => {
    expect(writePlateSetup(null, 'kg', readPlateSetup(null, 'kg'))).toBeNull();
    expect(writePlateSetup(null, 'lb', readPlateSetup(null, 'lb'))).toBeNull();
  });

  it('solo le differenze dai predefiniti, in kg', () => {
    const config = readPlateSetup(null, 'kg');
    config.plates = [20, 15, 10, 5, 2.5, 2];
    config.bars = config.bars.map((b) => (b.key === 'ez' ? { ...b, weight: 12 } : b));
    expect(writePlateSetup(null, 'kg', config)).toEqual({ kg: { plates: [20, 15, 10, 5, 2.5, 2], bars: { ez: 12 } } });
  });

  it('i dischi si salvano dal più grande, qualunque sia l\'ordine in cui arrivano', () => {
    const config = { ...readPlateSetup(null, 'kg'), plates: [2.5, 25, 5] };
    expect(writePlateSetup(null, 'kg', config).kg.plates).toEqual([25, 5, 2.5]);
  });

  it('i dischi uguali ai predefiniti non si salvano, in qualunque ordine', () => {
    const config = { ...readPlateSetup(null, 'lb'), plates: [5, 45, 2.5, 35, 25, 10] };
    expect(writePlateSetup(null, 'lb', config)).toBeNull();
  });

  it('«Senza bilanciere» non si scrive mai', () => {
    const config = readPlateSetup(null, 'kg');
    config.bars = config.bars.map((b) => (b.key === 'none' ? { ...b, weight: 5 } : b));
    expect(writePlateSetup(null, 'kg', config)).toBeNull();
  });

  it('l\'altra unità resta com\'è', () => {
    const setup = { kg: { plates: [20], bars: { ez: 12 } }, lb: { bars: { trap: 50 } } };
    const config = { ...readPlateSetup(setup, 'lb'), plates: [45, 10] };
    expect(writePlateSetup(setup, 'lb', config)).toEqual({ kg: { plates: [20], bars: { ez: 12 } }, lb: { plates: [45, 10], bars: { trap: 50 } } });
  });

  it('tornare ai predefiniti in un\'unità toglie solo quella parte', () => {
    const setup = { kg: { plates: [20], bars: { ez: 12 } }, lb: { bars: { trap: 50 } } };
    expect(writePlateSetup(setup, 'kg', readPlateSetup(null, 'kg'))).toEqual({ lb: { bars: { trap: 50 } } });
    expect(writePlateSetup({ kg: { plates: [20] } }, 'kg', readPlateSetup(null, 'kg'))).toBeNull();
  });

  it('un bilanciere personalizzato nuovo: nome in custom, peso nell\'unità mostrata', () => {
    const config = readPlateSetup(null, 'kg');
    config.bars = [...config.bars, { key: 'c1', custom: true, name: 'Casa', weight: 8, converted: false }];
    expect(writePlateSetup(null, 'kg', config)).toEqual({ kg: { bars: { c1: 8 } }, custom: [{ id: 'c1', name: 'Casa' }] });
  });

  it('un personalizzato convertito e non corretto non scrive il peso nell\'unità mostrata', () => {
    const setup = { kg: { bars: { c1: 8 } }, custom: [{ id: 'c1', name: 'Casa' }] };
    expect(writePlateSetup(setup, 'lb', readPlateSetup(setup, 'lb'))).toEqual(setup);
  });

  it('un personalizzato convertito e corretto scrive il peso nell\'unità mostrata', () => {
    const setup = { kg: { bars: { c1: 8 } }, custom: [{ id: 'c1', name: 'Casa' }] };
    const config = readPlateSetup(setup, 'lb');
    config.bars = config.bars.map((b) => (b.key === 'c1' ? { ...b, weight: 18, converted: false } : b));
    expect(writePlateSetup(setup, 'lb', config)).toEqual({ kg: { bars: { c1: 8 } }, lb: { bars: { c1: 18 } }, custom: [{ id: 'c1', name: 'Casa' }] });
  });

  it('un personalizzato eliminato sparisce dall\'elenco e dai pesi di tutte e due le unità', () => {
    const setup = {
      kg: { plates: [20], bars: { c1: 8, c2: 9 } },
      lb: { bars: { c1: 18 } },
      custom: [{ id: 'c1', name: 'Uno' }, { id: 'c2', name: 'Due' }],
    };
    const config = readPlateSetup(setup, 'kg');
    config.bars = config.bars.filter((b) => b.key !== 'c1');
    expect(writePlateSetup(setup, 'kg', config)).toEqual({ kg: { plates: [20], bars: { c2: 9 } }, custom: [{ id: 'c2', name: 'Due' }] });
    config.bars = config.bars.filter((b) => b.key !== 'c2');
    expect(writePlateSetup(setup, 'kg', config)).toEqual({ kg: { plates: [20] } });
  });

  it('il nome del personalizzato cambiato si salva', () => {
    const setup = { kg: { bars: { c1: 8 } }, custom: [{ id: 'c1', name: 'Casa' }] };
    const config = readPlateSetup(setup, 'kg');
    config.bars = config.bars.map((b) => (b.key === 'c1' ? { ...b, name: 'Palestra' } : b));
    expect(writePlateSetup(setup, 'kg', config).custom).toEqual([{ id: 'c1', name: 'Palestra' }]);
  });

  it('andata e ritorno: quello che si scrive si rilegge uguale', () => {
    const setup = {
      kg: { plates: [25, 20, 5, 2], bars: { ez: 12, trap: 22.5, c1: 8 } },
      lb: { plates: [45, 10], bars: { olympic: 44 } },
      custom: [{ id: 'c1', name: 'Bilanciere di casa' }],
    };
    for (const unit of ['kg', 'lb']) {
      expect(writePlateSetup(setup, unit, readPlateSetup(setup, unit))).toEqual(setup);
    }
  });

  it('lo scritto non contiene le chiavi vuote', () => {
    const setup = { lb: { plates: [45, 10] } };
    const out = writePlateSetup(setup, 'kg', readPlateSetup(setup, 'kg'));
    expect(out).toEqual(setup);
    expect(Object.keys(out)).toEqual(['lb']);
  });
});

describe('regole dei campi', () => {
  it('peso del bilanciere: da 0,25 a 50 kg / 110 lb, a passi di 0,25, virgola o punto', () => {
    expect(parseBarWeight('20', 'kg')).toBe(20);
    expect(parseBarWeight('12,5', 'kg')).toBe(12.5);
    expect(parseBarWeight('12.25', 'kg')).toBe(12.25);
    expect(parseBarWeight(' 0,25 ', 'kg')).toBe(0.25);
    expect(parseBarWeight('50', 'kg')).toBe(50);
    expect(parseBarWeight('110', 'lb')).toBe(110);
    expect(parseBarWeight('50,25', 'kg')).toBeNull();
    expect(parseBarWeight('111', 'lb')).toBeNull();
    expect(parseBarWeight('0', 'kg')).toBeNull();
    expect(parseBarWeight('0,2', 'kg')).toBeNull();
    expect(parseBarWeight('12,3', 'kg')).toBeNull();
    expect(parseBarWeight('', 'kg')).toBeNull();
    expect(parseBarWeight('abc', 'kg')).toBeNull();
    expect(parseBarWeight('-5', 'kg')).toBeNull();
    expect(parseBarWeight('1e1', 'kg')).toBeNull();
  });

  it('nome del personalizzato: da 1 a 30 caratteri, senza spazi attorno', () => {
    expect(cleanBarName('  Bilanciere di casa ')).toBe('Bilanciere di casa');
    expect(cleanBarName('a'.repeat(30))).toBe('a'.repeat(30));
    expect(cleanBarName('a'.repeat(31))).toBeNull();
    expect(cleanBarName('\u{1F3CB}'.repeat(30))).toBe('\u{1F3CB}'.repeat(30));
    expect(cleanBarName('   ')).toBeNull();
    expect(cleanBarName('')).toBeNull();
    expect(cleanBarName('a\nb')).toBeNull();
  });

  it('nome del personalizzato: le stesse regole del server sui caratteri invisibili', () => {
    expect(cleanBarName('\u200B')).toBeNull(); // spazio a larghezza zero
    expect(cleanBarName('Casa\u00ADbis')).toBeNull(); // trattino morbido
    expect(cleanBarName('Casa\u202Eabc')).toBeNull(); // inversione del testo
    expect(cleanBarName('\uFEFFCasa')).toBeNull();
    expect(cleanBarName('\u0301')).toBeNull(); // solo un accento combinante
    expect(cleanBarName('a\u2028b')).toBeNull(); // separatore di riga
    expect(cleanBarName('a\u2029b')).toBeNull(); // separatore di paragrafo
    expect(cleanBarName('\uD800')).toBeNull(); // surrogato isolato: il server lo rifiuta
    expect(cleanBarName('ab\uDC00c')).toBeNull();
  });

  it('nome del personalizzato: emoji composte, accenti e spazi interni si accettano', () => {
    expect(cleanBarName('Bilanciere \u{1F3CB}\uFE0F\u200D\u2642\uFE0F')).toBe('Bilanciere \u{1F3CB}\uFE0F\u200D\u2642\uFE0F');
    expect(cleanBarName('\u{1F468}\u200D\u{1F469}\u200D\u{1F467}')).toBe('\u{1F468}\u200D\u{1F469}\u200D\u{1F467}');
    expect(cleanBarName('Perch\u00E9 e\u0301')).toBe('Perch\u00E9 e\u0301');
    expect(cleanBarName('Il mio  bilanciere')).toBe('Il mio  bilanciere');
  });

  it('nome del personalizzato: gli spazi Unicode in testa e in coda si tolgono', () => {
    expect(cleanBarName('\u00A0\u3000Casa\u2003')).toBe('Casa');
    expect(cleanBarName('\u00A0\u3000')).toBeNull();
  });

  it('nome del personalizzato: 30 punti di codice sì, 31 no (le emoji composte contano per i loro punti)', () => {
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'; // 5 punti di codice
    expect(cleanBarName(family.repeat(6))).toBe(family.repeat(6));
    expect(cleanBarName(`${family.repeat(6)}a`)).toBeNull();
  });

  it('id del prossimo personalizzato: c1, c2... mai uno già usato', () => {
    expect(nextCustomId([])).toBe('c1');
    expect(nextCustomId(['c1'])).toBe('c2');
    expect(nextCustomId(['c1', 'c3'])).toBe('c4');
    expect(nextCustomId(['c9', 'c10'])).toBe('c11');
  });
});

describe('barExists: il bilanciere c\'è', () => {
  const setup = { custom: [{ id: 'c1', name: 'Casa' }] };

  it('i bilancieri del catalogo ci sono sempre', () => {
    for (const key of ['olympic', 'olympic_light', 'ez', 'trap', 'smith', 'none']) expect(barExists(key, null)).toBe(true);
  });

  it('un personalizzato c\'è solo se l\'account lo ha', () => {
    expect(barExists('c1', setup)).toBe(true);
    expect(barExists('c2', setup)).toBe(false);
    expect(barExists('c1', null)).toBe(false);
    expect(barExists('c1', {})).toBe(false);
  });

  it('una chiave che non è un testo o non è un bilanciere non c\'è', () => {
    expect(barExists(undefined, setup)).toBe(false);
    expect(barExists(3, setup)).toBe(false);
    expect(barExists('xyz', setup)).toBe(false);
  });
});

describe('exerciseBar: il bilanciere di un esercizio', () => {
  const setup = { kg: { bars: { c1: 8 } }, custom: [{ id: 'c1', name: 'Casa' }] };

  it('predefinito per attrezzo', () => {
    expect(exerciseBar('bilanciere', 1, {}, null)).toEqual({ key: 'olympic', shown: true });
    expect(exerciseBar('multipower', 1, {}, null)).toEqual({ key: 'smith', shown: true });
    expect(exerciseBar('macchina', 1, {}, null)).toEqual({ key: 'none', shown: false });
    expect(exerciseBar(null, 1, {}, null)).toEqual({ key: 'none', shown: false });
    expect(exerciseBar(undefined, 1, {}, null)).toEqual({ key: 'none', shown: false });
  });

  it('manubri, cavi, corpo libero, kettlebell: nessun calcolatore, anche con una voce salvata', () => {
    for (const equipment of ['manubri', 'cavi', 'corpo_libero', 'kettlebell']) {
      expect(exerciseBar(equipment, 1, {}, null)).toBeNull();
      expect(exerciseBar(equipment, 1, { 1: 'ez' }, null)).toBeNull();
    }
  });

  it('la scelta fatta per l\'esercizio vince, del catalogo o personalizzata', () => {
    expect(exerciseBar('bilanciere', 7, { 7: 'ez' }, null)).toEqual({ key: 'ez', shown: true });
    expect(exerciseBar('bilanciere', 7, { 7: 'c1' }, setup)).toEqual({ key: 'c1', shown: true });
  });

  it('macchina e senza attrezzo si mostrano solo dopo una scelta', () => {
    expect(exerciseBar('macchina', 7, { 7: 'olympic' }, null)).toEqual({ key: 'olympic', shown: true });
    expect(exerciseBar(null, 7, { 7: 'none' }, null)).toEqual({ key: 'none', shown: true });
    expect(exerciseBar('macchina', 8, { 7: 'olympic' }, null)).toEqual({ key: 'none', shown: false });
  });

  it('una voce che punta a un bilanciere che non c\'è si ignora', () => {
    expect(exerciseBar('bilanciere', 7, { 7: 'c2' }, setup)).toEqual({ key: 'olympic', shown: true });
    expect(exerciseBar('bilanciere', 7, { 7: 'c1' }, null)).toEqual({ key: 'olympic', shown: true });
    expect(exerciseBar('macchina', 7, { 7: 'c1' }, null)).toEqual({ key: 'none', shown: false });
    expect(exerciseBar('bilanciere', 7, { 7: 'xyz' }, setup)).toEqual({ key: 'olympic', shown: true });
  });

  it('l\'id dell\'esercizio può essere un numero o un testo; senza mappa vale il predefinito', () => {
    expect(exerciseBar('bilanciere', '7', { 7: 'ez' }, null).key).toBe('ez');
    expect(exerciseBar('bilanciere', 7, { 7: 'ez' }, null).key).toBe('ez');
    expect(exerciseBar('bilanciere', 7, undefined, null).key).toBe('olympic');
  });
});

describe('plateGroups: i dischi di un lato raggruppati', () => {
  it('senza dischi non c\'è nessun gruppo', () => {
    expect(plateGroups([])).toEqual([]);
  });

  it('dischi tutti diversi: uno per gruppo, nello stesso ordine', () => {
    expect(plateGroups([20, 15, 5])).toEqual([{ plate: 20, count: 1 }, { plate: 15, count: 1 }, { plate: 5, count: 1 }]);
  });

  it('fino a due uguali restano separati (si ripetono)', () => {
    expect(plateGroups([20, 20, 5])).toEqual([{ plate: 20, count: 1 }, { plate: 20, count: 1 }, { plate: 5, count: 1 }]);
    expect(plateGroups([2.5, 2.5])).toEqual([{ plate: 2.5, count: 1 }, { plate: 2.5, count: 1 }]);
  });

  it('da tre uguali in su si raggruppano', () => {
    expect(plateGroups([20, 20, 20])).toEqual([{ plate: 20, count: 3 }]);
    expect(plateGroups([20, 20, 20, 20])).toEqual([{ plate: 20, count: 4 }]);
  });

  it('gruppi misti: ogni disco decide per conto suo', () => {
    expect(plateGroups([20, 20, 20, 5, 5, 1.25])).toEqual([
      { plate: 20, count: 3 }, { plate: 5, count: 1 }, { plate: 5, count: 1 }, { plate: 1.25, count: 1 },
    ]);
    expect(plateGroups([25, 25, 10, 10, 10])).toEqual([
      { plate: 25, count: 1 }, { plate: 25, count: 1 }, { plate: 10, count: 3 },
    ]);
  });

  it('con i dischi di platesPerSide: 180 kg con i predefiniti sono 4×20', () => {
    const { plates } = platesPerSide(180, 20, KG);
    expect(plateGroups(plates)).toEqual([{ plate: 20, count: 4 }]);
  });
});

describe('plateChange: cosa cambia tra due carichi', () => {
  it('liste uguali: niente da togliere né da aggiungere', () => {
    expect(plateChange([20, 15, 5], [20, 15, 5])).toEqual({ remove: [], add: [] });
    expect(plateChange([20, 20], [20, 20])).toEqual({ remove: [], add: [] });
  });

  it('due liste vuote (due volte il solo bilanciere): niente', () => {
    expect(plateChange([], [])).toEqual({ remove: [], add: [] });
  });

  it('solo da togliere: [20, 15, 5] → [20, 15] toglie il 5', () => {
    expect(plateChange([20, 15, 5], [20, 15])).toEqual({ remove: [5], add: [] });
  });

  it('solo da aggiungere: [20] → [20, 15, 5] aggiunge 15 e 5, dal più grande', () => {
    expect(plateChange([20], [20, 15, 5])).toEqual({ remove: [], add: [15, 5] });
  });

  it('tutti e due: [20, 15] → [15, 5, 5] toglie 20 e aggiunge 5 e 5', () => {
    expect(plateChange([20, 15], [15, 5, 5])).toEqual({ remove: [20], add: [5, 5] });
  });

  it('le ripetizioni si contano: [20, 20] → [20, 15, 5] toglie un solo 20', () => {
    expect(plateChange([20, 20], [20, 15, 5])).toEqual({ remove: [20], add: [15, 5] });
  });

  it('le ripetizioni si contano anche in aggiunta: [20] → [20, 20, 20] aggiunge due 20', () => {
    expect(plateChange([20], [20, 20, 20])).toEqual({ remove: [], add: [20, 20] });
  });

  it('una lista vuota da una parte: tutto da togliere, o tutto da aggiungere', () => {
    expect(plateChange([20, 5], [])).toEqual({ remove: [20, 5], add: [] });
    expect(plateChange([], [20, 5])).toEqual({ remove: [], add: [20, 5] });
  });

  it('non modifica le liste che riceve', () => {
    const from = [20, 20, 5];
    const to = [20, 15];
    plateChange(from, to);
    expect(from).toEqual([20, 20, 5]);
    expect(to).toEqual([20, 15]);
  });
});

describe('planLoads: il carico che fa cambiare meno dischi tra le serie', () => {
  // Il conto fisico: per togliere un disco interno bisogna sfilare quelli fuori. Dischi da sfilare e infilare = lunghezze meno
  // due volte l'inizio in comune.
  const moves = (a, b) => {
    let common = 0;
    while (common < a.length && common < b.length && a[common] === b[common]) common += 1;
    return a.length + b.length - 2 * common;
  };
  const totalMoves = (loads) => {
    const present = loads.filter(Boolean);
    return present.slice(1).reduce((sum, load, i) => sum + moves(present[i], load), 0);
  };
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const greedy = (weights, bar, active) => weights.map((w) => {
    const r = w === null ? null : platesPerSide(w, bar, active);
    return r?.status === 'plates' ? r.plates : null;
  });
  const KG_PLUS = [25, 20, 15, 10, 5, 2.5, 1.25];

  describe('gli esempi', () => {
    // [pesi, bilanciere, dischi attivi, carichi attesi]
    const CASES = [
      [[100, 90, 90], 20, KG, [[20, 15, 5], [20, 15], [20, 15]]],
      [[100, 85], 20, KG, [[20, 10, 10], [20, 10, 2.5]]],
      [[100, 95], 20, KG, [[20, 15, 2.5, 2.5], [20, 15, 2.5]]],
      [[60, 70, 80, 90, 100], 20, KG, [[20], [20, 5], [20, 10], [20, 15], [20, 15, 5]]],
      [[60, 80, 100, 90], 20, KG, [[20], [20, 10], [20, 10, 10], [20, 10, 5]]],
      [[80, 80, 80], 20, KG, [[20, 10], [20, 10], [20, 10]]],
      [[100, null, 90], 20, KG, [[20, 15, 5], null, [20, 15]]],
      // non componibili: il totale è quello di platesPerSide (il più alto componibile sotto il peso)
      [[101, 91], 20, KG, [[20, 15, 5], [20, 15]]],
      // lb, bilanciere da 45
      [[225, 205, 205], 45, LB, [[45, 35, 10], [45, 35], [45, 35]]],
      // con il disco da 25 attivo
      [[100, 90], 20, KG_PLUS, [[25, 10, 5], [25, 10]]],
    ];
    it.each(CASES)('%j (bilanciere %d)', (weights, bar, active, expected) => {
      expect(planLoads(weights, bar, active)).toEqual(expected);
    });

    it('top set e back-off a 100 e 90: nel recupero si toglie solo il 5', () => {
      const [top, back] = planLoads([100, 90], 20, KG);
      expect(plateChange(top, back)).toEqual({ remove: [5], add: [] });
    });
  });

  describe('casi limite', () => {
    it('un solo peso: i dischi più grandi', () => {
      expect(planLoads([100], 20, KG)).toEqual([[20, 20]]);
    });

    it('lista vuota: lista vuota', () => {
      expect(planLoads([], 20, KG)).toEqual([]);
    });

    it('tutti null: tutti null', () => {
      expect(planLoads([null, null, null], 20, KG)).toEqual([null, null, null]);
    });

    it('un peso sotto il bilanciere dà null e le altre serie si pianificano fra loro', () => {
      expect(planLoads([100, 15, 90], 20, KG)).toEqual([[20, 15, 5], null, [20, 15]]);
    });

    it('un peso uguale al bilanciere in mezzo (nessun disco da mettere) dà null e le altre si pianificano fra loro', () => {
      expect(planLoads([100, 20, 90], 20, KG)).toEqual([[20, 15, 5], null, [20, 15]]);
    });

    it('senza bilanciere (0 kg) i dischi sono quelli del peso intero per lato', () => {
      // 180 kg → 90 per lato = 4×20 + 10; 160 → 80 = 4×20
      expect(planLoads([180, 160], 0, KG)).toEqual([[20, 20, 20, 20, 10], [20, 20, 20, 20]]);
    });

    it('un peso oltre il tetto del calcolo dà null', () => {
      expect(planLoads([100, 99999, 90], 20, KG)).toEqual([[20, 15, 5], null, [20, 15]]);
    });
  });

  describe('le regole del disegno', () => {
    it('il completamento che non arriva esatto al totale si scarta', () => {
      // Con soli 20 e 15: 100 kg sono [20, 20]; l'inizio [20, 15] di 95 kg lascerebbe 5 da completare, e senza un disco da 5
      // il carico [20, 15] sarebbe 35 per lato invece di 40
      const [top, back] = planLoads([100, 95], 20, [20, 15]);
      expect(top).toEqual([20, 20]);
      expect(back).toEqual([20, 15]);
      expect(sum(top)).toBe(40);
    });

    it('il completamento usa solo dischi non più grandi dell\'ultimo dell\'inizio: il carico resta ordinato dal più grande', () => {
      planLoads([60, 80, 100, 90, 120, 95], 20, KG).forEach((load) => {
        expect(load).toEqual([...load].sort((a, b) => b - a));
      });
    });

    it('non mette più di due dischi uguali (tranne il più grande): 95 e 85 non finiscono in 20 · 10 · 2,5 · 2,5 · 2,5', () => {
      // Senza il limite il 95 sarebbe [20, 10, 2.5, 2.5, 2.5] (2 mosse sull'85); con il limite il migliore è [20, 10, 5, 2.5] (3 mosse)
      expect(planLoads([95, 85], 20, KG)).toEqual([[20, 10, 5, 2.5], [20, 10, 2.5]]);
    });

    it('il disco più grande attivo può ripetersi quanto serve', () => {
      expect(planLoads([140, 100], 20, KG)).toEqual([[20, 20, 20], [20, 20]]);
    });

    it('a parità di mosse vince la sequenza con meno dischi in tutto', () => {
      // Per i tre pesi [20,15] [20,15,10,2.5] [20,15,15] costano 5 mosse e 9 dischi; [20,15] [20,20,5,2.5] [20,20,5,2.5,2.5] altre 5 mosse e 11 dischi
      expect(planLoads([90, 115, 120], 20, KG)).toEqual([[20, 15], [20, 15, 10, 2.5], [20, 15, 15]]);
    });

    it('a parità di mosse e di dischi vincono i dischi più grandi', () => {
      // Per il 120 sia [20, 20, 10] sia [20, 15, 15] costano 2 mosse dopo il 60 e hanno 3 dischi
      expect(planLoads([90, 60, 120], 20, KG)).toEqual([[20, 15], [20], [20, 20, 10]]);
    });

    it('a parità ancora i dischi più grandi, anche con più candidati per serie e dopo la prima serie', () => {
      // Per il 133 e il 108,5 sia [25, 15, ...] sia [20, 20, ...] costano le stesse mosse e gli stessi dischi: vince chi parte dal disco più grande
      expect(planLoads([58, 68.5, 33, 133, 108.5], 20, KG_PLUS)).toEqual([
        [15, 2.5, 1.25], [20, 2.5, 1.25], [5, 1.25], [25, 15, 15, 1.25], [25, 15, 2.5, 1.25],
      ]);
    });

    it('a parità ancora i dischi più grandi, anche sulla prima serie', () => {
      // Per il primo carico [45, 5] e [25, 25] portano alle stesse mosse e agli stessi dischi nel resto della sequenza: vince [45, 5]
      expect(planLoads([145, 55.5, 111.5, 120.5, 52], 45, LB)).toEqual([[45, 5], [5], [25, 5, 2.5], [35, 2.5], [2.5]]);
    });

    it('senza pesi che si confrontano, il carico è quello dei dischi più grandi', () => {
      expect(planLoads([100, null, null], 20, KG)).toEqual([[20, 20], null, null]);
    });
  });

  describe('proprietà su sequenze fisse', () => {
    // Generatore con seme (mulberry32): le stesse sequenze a ogni giro
    const rng = (seed) => () => {
      let t = (seed += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const SETUPS = [
      { name: 'kg', bar: 20, active: KG, min: 20, max: 220, step: 2.5 },
      { name: 'kg con il 25', bar: 20, active: KG_PLUS, min: 20, max: 220, step: 2.5 },
      { name: 'kg senza i piccoli', bar: 20, active: [20, 15, 10, 5], min: 20, max: 200, step: 1 },
      { name: 'lb', bar: 45, active: LB, min: 45, max: 500, step: 5 },
    ];
    const sequences = (setup) => {
      const next = rng(7);
      return Array.from({ length: 120 }, () => Array.from({ length: 1 + Math.floor(next() * 6) }, () => (next() < 0.1
        ? null
        : setup.min + Math.floor(next() * ((setup.max - setup.min) / setup.step + 1)) * setup.step)));
    };

    SETUPS.forEach((setup) => {
      describe(setup.name, () => {
        // Calcolate al primo uso, così un test che manca fallisce da solo e non il file intero
        let cache = null;
        const compute = () => {
          cache ??= sequences(setup).map((weights) => ({ weights, plan: planLoads(weights, setup.bar, setup.active), big: greedy(weights, setup.bar, setup.active) }));
          return cache;
        };

        it('stessa lunghezza, e null dove i dischi più grandi non hanno carico', () => {
          compute().forEach(({ weights, plan, big }) => {
            expect(plan).toHaveLength(weights.length);
            expect(plan.map((load) => load === null)).toEqual(big.map((load) => load === null));
          });
        });

        it('stesso totale per lato di platesPerSide, e solo dischi attivi', () => {
          compute().forEach(({ plan, big }) => {
            plan.forEach((load, i) => {
              if (!load) return;
              expect(sum(load)).toBe(sum(big[i]));
              load.forEach((plate) => expect(setup.active).toContain(plate));
            });
          });
        });

        it('ogni carico è ordinato dal più grande', () => {
          compute().forEach(({ plan }) => plan.forEach((load) => load && expect(load).toEqual([...load].sort((a, b) => b - a))));
        });

        it('mai più di due dischi uguali, tranne il più grande attivo e i carichi dei dischi più grandi', () => {
          const largest = Math.max(...setup.active);
          compute().forEach(({ plan, big }) => plan.forEach((load, i) => {
            if (!load || load.join() === big[i].join()) return;
            load.filter((plate) => plate !== largest).forEach((plate) => expect(load.filter((p) => p === plate).length).toBeLessThanOrEqual(2));
          }));
        });

        it('mai più mosse dei dischi più grandi su tutta la sequenza', () => {
          compute().forEach(({ plan, big }) => expect(totalMoves(plan)).toBeLessThanOrEqual(totalMoves(big)));
        });

        it('stesso ingresso, stessa uscita, senza toccare l\'ingresso', () => {
          compute().slice(0, 40).forEach(({ weights, plan }) => {
            const before = [...weights];
            expect(planLoads(weights, setup.bar, setup.active)).toEqual(plan);
            expect(weights).toEqual(before);
          });
        });

        it('i risultati migliorano davvero qualche sequenza (il generatore non è vuoto)', () => {
          expect(compute().some(({ plan, big }) => totalMoves(plan) < totalMoves(big))).toBe(true);
        });
      });
    });
  });
});
