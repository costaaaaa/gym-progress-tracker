// Guardia: ogni finestra (<Dialog>) usa gli strumenti di theme/dialogActionsWrap.js, così con il testo al 200% (WCAG 1.4.4)
// il testo si spezza invece di uscire dalla finestra e i pulsanti vanno a capo. Una finestra nuova senza questi strumenti
// fa fallire la guardia: o li usa, o si scrive qui il motivo per cui non servono.
import { describe, it, expect } from 'vitest';
import { sourceOffenders } from '../test/sourceFiles';
import { parseSource, walkAst } from '../test/sourceAst';

// File con un <Dialog> senza gli strumenti, e perché
const ALLOWED = {};

const WRAP_TOOLS = /\b(FULL_WIDTH_DIALOG_WRAP|SHRINK_DIALOG_WRAP|DIALOG_TEXT_SX|paperSx|PaperProps)\b/;

const dialogsWithoutWrap = (text, fileName) => {
  const found = [];
  const ast = parseSource(text, fileName);
  walkAst(ast, (node) => {
    if (node.type !== 'JSXOpeningElement' || node.name.type !== 'JSXIdentifier' || node.name.name !== 'Dialog') return;
    if (!WRAP_TOOLS.test(text.slice(node.start, node.end))) found.push(`<Dialog> riga ${text.slice(0, node.start).split('\n').length}`);
  });
  return found;
};

describe('guardia delle finestre al 200%', () => {
  it('trova un Dialog senza gli strumenti e lascia stare quello che li usa', () => {
    expect(dialogsWithoutWrap('const a = <Dialog open onClose={f}>x</Dialog>;', 'prova.jsx')).toHaveLength(1);
    expect(dialogsWithoutWrap('const a = <Dialog open PaperProps={{ sx: FULL_WIDTH_DIALOG_WRAP.paperSx }}>x</Dialog>;', 'prova.jsx')).toEqual([]);
    expect(dialogsWithoutWrap('const a = <Dialog open sx={SHRINK_DIALOG_WRAP.rootSx} PaperProps={{ sx: SHRINK_DIALOG_WRAP.paperSx }}>x</Dialog>;', 'prova.jsx')).toEqual([]);
  });

  it('ogni <Dialog> dei sorgenti usa gli strumenti, salvo i file elencati con il loro motivo', () => {
    expect(sourceOffenders(dialogsWithoutWrap, Object.keys(ALLOWED))).toEqual([]);
  });
});
