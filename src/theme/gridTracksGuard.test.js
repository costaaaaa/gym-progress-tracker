// Guardia: nessuna colonna `fr` scritta a mano fuori da un `minmax(…)`. `1fr` vale `minmax(auto, 1fr)`: il minimo è il
// contenuto, quindi una parola lunga, un campo o il testo ingrandito al 200% (WCAG 1.4.4, 1.4.10) allargano la colonna oltre
// la pagina. Dentro un `minmax(…)` il minimo lo sceglie chi scrive: `minmax(0, 1fr)` o `minmax(min(9rem, 100%), 1fr)` la
// lasciano restringersi. Limite: la guardia non controlla che quel minimo sia restringibile, accetta ogni `minmax(…)`,
// anche `minmax(20rem, 1fr)`. A 100% la griglia è identica finché il contenuto sta.
import { describe, it, expect } from 'vitest';
import { sourceOffenders } from '../test/sourceFiles';
import { parseSource, walkAst, keyNameOf, staticTextOf } from '../test/sourceAst';

// File con una colonna `fr` senza minimo, e perché
const SKIPPED_FILES = [];

const bareFractions = (text, fileName) => {
  const found = [];
  walkAst(parseSource(text, fileName), (node) => {
    const key = keyNameOf(node);
    if (key !== 'gridTemplateColumns' && key !== 'grid-template-columns') return;
    const literals = [];
    walkAst(node.value, (inner) => {
      const value = staticTextOf(inner);
      if (value !== null) literals.push(value);
    });
    for (const literal of literals) {
      const rest = literal.replace(/minmax\((?:[^()]|\([^()]*\))*\)/g, '');
      found.push(...(rest.match(/\d+(?:\.\d+)?fr\b/g) || []));
    }
  });
  return found;
};

describe('guardia delle colonne fr', () => {
  it('trova le colonne `fr` fuori da un minmax(…) e lascia stare quelle dentro', () => {
    expect(bareFractions("const o = { gridTemplateColumns: '1fr auto' };")).toEqual(['1fr']);
    expect(bareFractions("const o = { gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) 2fr' } };")).toEqual(['1fr', '2fr']);
    expect(bareFractions("const o = { gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' };")).toEqual([]);
    expect(bareFractions("const o = { gridTemplateColumns: 'repeat(auto-fill, minmax(min(9rem, 100%), 1fr))' };")).toEqual([]);
  });

  it('nei sorgenti ogni colonna `fr` sta dentro un minmax(…)', () => {
    expect(sourceOffenders(bareFractions, SKIPPED_FILES)).toEqual([]);
  });
});
