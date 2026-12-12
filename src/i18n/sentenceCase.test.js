// I testi dell'app sono in "sentence case": maiuscola solo a inizio frase e sui nomi propri, mai Title Case né tutto maiuscolo.
import { describe, it, expect } from 'vitest';
import it_ from './it.json';
import en from './en.json';

// Nomi propri e sigle che restano maiuscoli anche a metà frase.
const NOMI_PROPRI = new Set([
  'LiftIndex', 'Focus', 'Free', 'Plus', 'Pro', 'Apple', 'Salute', 'Health', 'Connect', 'Google', 'iPhone', 'Android', 'iOS',
  'Epley', 'English', 'Italian', 'Monday', 'Wednesday', 'Sunday', 'I', 'Home', 'Account',
  'PR', 'PRs', '1RM', 'RPE', 'XP', 'ID', 'JSON', 'AI',
  // Bilancieri: la barra EZ (sigla) e l'Olympic bar (dai Giochi olimpici)
  'EZ', 'Olympic',
]);

// Fuori ticket: testo del cartoncino (canvas), segnaposto del codice gruppo e tre nomi dei traguardi
// (contengono nomi propri: Space Shuttle, Stazione Spaziale, Torre Eiffel).
const ESCLUSE = [/^share\.card\./, /^groups\.code\.placeholder$/, /^achievement\.tonnage_(iss|shuttle|eiffel)$/];

const appiattisci = (obj, prefisso = '', out = {}) => {
  for (const [k, v] of Object.entries(obj)) {
    const chiave = prefisso ? `${prefisso}.${k}` : k;
    if (v && typeof v === 'object') appiattisci(v, chiave, out);
    else if (typeof v === 'string') out[chiave] = v;
  }
  return out;
};

// Toglie segnaposto, tag e simboli iniziali (emoji, "+"), così la prima parola vera conta come inizio frase.
const pulisci = (testo) => testo.replace(/\{\{[^}]*\}\}/g, 'x').replace(/<[^>]+>/g, '').replace(/^[^\p{L}\p{N}]+/u, '');

const maiuscoleSbagliate = (valore) => {
  const testo = pulisci(valore);
  const trovate = [];
  for (const m of testo.matchAll(/[\p{L}\p{N}]+/gu)) {
    const parola = m[0];
    if (!/^\p{Lu}/u.test(parola) || NOMI_PROPRI.has(parola)) continue;
    const prima = testo.slice(0, m.index).replace(/[\s«“"'(¡¿]+$/u, '');
    const davanti = testo.slice(0, m.index);
    const inizioFrase = prima === '' || /[.!?:]$/.test(prima) || /\n\s*$/.test(davanti) || /\s[–—]\s+$/.test(davanti);
    if (!inizioFrase) trovate.push(parola);
  }
  return trovate;
};

const tuttoMaiuscolo = (valore) => {
  const testo = pulisci(valore);
  if (NOMI_PROPRI.has(testo)) return false;
  const lettere = testo.match(/\p{L}/gu) || [];
  return lettere.length >= 2 && lettere.every((l) => l === l.toUpperCase() && l !== l.toLowerCase());
};

const errori = (lingua) => Object.entries(appiattisci(lingua))
  .filter(([chiave]) => !ESCLUSE.some((re) => re.test(chiave)))
  .filter(([, valore]) => maiuscoleSbagliate(valore).length > 0 || tuttoMaiuscolo(valore))
  .map(([chiave, valore]) => `${chiave}: ${JSON.stringify(valore)}`);

describe('testi: sentence case', () => {
  it('in italiano nessuna parola a metà frase inizia con la maiuscola e nessun testo è tutto maiuscolo', () => {
    expect(errori(it_)).toEqual([]);
  });

  it('in inglese nessuna parola a metà frase inizia con la maiuscola e nessun testo è tutto maiuscolo', () => {
    expect(errori(en)).toEqual([]);
  });
});

describe('testi: maiuscola dopo il trattino lungo', () => {
  it('"LiftIndex – Diario allenamento" passa: dopo " – " e " — " si riparte con la maiuscola', () => {
    expect(maiuscoleSbagliate('LiftIndex – Diario allenamento palestra')).toEqual([]);
    expect(maiuscoleSbagliate('LiftIndex — Gym workout log')).toEqual([]);
  });

  it('ma la seconda parola dopo il trattino resta vietata: "Diario Allenamento"', () => {
    expect(maiuscoleSbagliate('LiftIndex – Diario Allenamento palestra')).toEqual(['Allenamento']);
  });
});
