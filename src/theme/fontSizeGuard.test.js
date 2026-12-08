// Guardia: nessun fontSize in px scritto a mano nei sorgenti. Con il testo al 200% (WCAG 1.4.4) un corpo in px resta
// fermo mentre il resto cresce; in rem segue la dimensione del testo scelta nel browser, e a 100% è identico (1 rem = 16 px).
// Fuori dalla guardia: le icone (non sono testo: la loro misura resta in px) e le card su canvas (immagini a misura fissa).
import { describe, it, expect } from 'vitest';
import { sourceOffenders } from '../test/sourceFiles';
import { parseSource, walkAst, keyNameOf, staticTextOf } from '../test/sourceAst';

// Card che si condividono: immagini disegnate su canvas, a misura fissa, non testo della pagina
const SKIPPED_FILES = [
  'utils/shareCard.js',
  'utils/renderShareCard.js',
  'utils/celebrate.js',
  // Assi del grafico dell'andamento: testo dentro l'SVG di Recharts, con l'asse Y largo 40 px (da rivedere con l'area Progressi)
  'pages/progress/ExerciseChart.jsx',
];

const ICON_ELEMENT_RE = /(Icon|Outlined)$/;

// Nome dell'elemento JSX che porta l'attributo: «Icon» di item.Icon, «AddIcon», «GroupsOutlined»
const elementNameOf = (opening) => {
  const name = opening.name;
  return name.type === 'JSXMemberExpression' ? name.property.name : name.name;
};

// Nodi letterali del valore di un fontSize: numeri (in sx valgono px), stringhe con «px», anche dentro un oggetto
// responsivo, un ternario o un template
function* literalsOf(node) {
  if (!node) return;
  switch (node.type) {
    case 'JSXExpressionContainer': yield* literalsOf(node.expression); break;
    case 'ConditionalExpression': yield* literalsOf(node.consequent); yield* literalsOf(node.alternate); break;
    case 'LogicalExpression': yield* literalsOf(node.left); yield* literalsOf(node.right); break;
    case 'ObjectExpression': for (const prop of node.properties) yield* literalsOf(prop.value); break;
    case 'Literal': yield node; break;
    case 'TemplateLiteral': yield* node.quasis; break;
    default: break;
  }
}

const pxOf = (node) => {
  if (typeof node.value === 'number') return String(node.value);
  return staticTextOf(node)?.match(/\d+(?:\.\d+)?px/g) || [];
};

// L'elemento JSX più vicino che ha questo nodo dentro uno dei suoi attributi
const openingOf = (ancestors) => ancestors.find((a) => a.type === 'JSXOpeningElement');

function pxFontSizes(text, fileName) {
  const found = [];
  walkAst(parseSource(text, fileName), (node, ancestors) => {
    if (keyNameOf(node) !== 'fontSize') return;
    const opening = openingOf(ancestors);
    if (opening && ICON_ELEMENT_RE.test(elementNameOf(opening))) return;
    for (const literal of literalsOf(node.value)) found.push(...[pxOf(literal)].flat());
  });
  return found;
}

describe('guardia fontSize in px: cosa trova', () => {
  it('trova un numero in sx e una stringa in px', () => {
    expect(pxFontSizes('const o = { fontSize: 16 };')).toEqual(['16']);
    expect(pxFontSizes("const o = { fontSize: '14px' };")).toEqual(['14px']);
    expect(pxFontSizes('const o = { fontSize: `10.5px` };')).toEqual(['10.5px']);
  });

  it('trova i numeri di un oggetto responsivo e i rami di un ternario', () => {
    expect(pxFontSizes('const o = { fontSize: { xs: 16, sm: 20 } };')).toEqual(['16', '20']);
    expect(pxFontSizes("const o = { fontSize: a ? 13 : '0.8rem' };")).toEqual(['13']);
  });

  it('trova il prop JSX fontSize={11}', () => {
    expect(pxFontSizes('<XAxis fontSize={11} />;')).toEqual(['11']);
  });

  it('non trova rem, em, calc, parole chiave né valori non scritti a mano', () => {
    expect(pxFontSizes("const o = { fontSize: '1rem' };")).toEqual([]);
    expect(pxFontSizes("const o = { fontSize: '1.2em' };")).toEqual([]);
    expect(pxFontSizes('const o = { fontSize: `calc(var(--ring) * 44 / ${size})` };')).toEqual([]);
    expect(pxFontSizes('<AddIcon fontSize="small" />;')).toEqual([]);
    expect(pxFontSizes('const o = { fontSize };')).toEqual([]);
    expect(pxFontSizes('const o = { fontSize: size };')).toEqual([]);
  });

  it('lascia le icone: la loro misura non è testo', () => {
    expect(pxFontSizes('<CheckIcon sx={{ fontSize: 18 }} />;')).toEqual([]);
    expect(pxFontSizes('<item.Icon sx={{ fontSize: 21 }} />;')).toEqual([]);
    expect(pxFontSizes('<GroupsOutlined sx={{ fontSize: 48 }} />;')).toEqual([]);
    expect(pxFontSizes('<Typography sx={{ fontSize: 18 }} />;')).toEqual(['18']);
    expect(pxFontSizes('<Button startIcon={<AddIcon />} sx={{ fontSize: 16 }} />;')).toEqual(['16']);
  });
});

describe('guardia fontSize in px: i sorgenti', () => {
  it('nessun file sotto src/ scrive a mano un fontSize in px', () => {
    expect(sourceOffenders(pxFontSizes, SKIPPED_FILES)).toEqual([]);
  });
});
