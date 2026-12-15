import { LB_IN_KG, MAX_WEIGHT, kgToDisplay, maxWeightInUnit } from './weightUnit';

// Dischi e bilancieri: dati fissi, lettura e scrittura di `plate_setup` e calcolo dei dischi per lato. File puro (nessun
// import da i18n, React o dal browser, niente testi: restituisce dati, le parole le mettono i componenti). Condiviso tra
// i client: stesso file e stesso test.
// I pesi si contano in quarti di unità (0,25), così 1,25 e 0,25 non passano dalla virgola mobile.

// Dischi ammessi per unità, dal più grande, e quelli attivi all'inizio
export const PLATES_BY_UNIT = {
  kg: [25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5],
  lb: [55, 45, 35, 25, 10, 5, 2.5, 1.25],
};
export const DEFAULT_PLATES = {
  kg: [20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 10, 5, 2.5],
};

// Bilancieri del catalogo, nell'ordine in cui si mostrano, e il loro peso predefinito: kg e lb sono valori propri, senza conversione
export const CATALOG_BARS = ['olympic', 'olympic_light', 'ez', 'trap', 'smith', 'none'];
export const DEFAULT_BAR_WEIGHTS = {
  kg: { olympic: 20, olympic_light: 15, ez: 10, trap: 25, smith: 15, none: 0 },
  lb: { olympic: 45, olympic_light: 35, ez: 25, trap: 55, smith: 35, none: 0 },
};

// Limiti come quelli del server (backend/lib/plate_rules.php): peso del bilanciere da 0,25 a BAR_MAX a passi di 0,25,
// fino a 4 personalizzati, nome da 1 a 30 caratteri
export const BAR_MAX = { kg: 50, lb: 110 };
export const CUSTOM_MAX = 4;
export const CUSTOM_NAME_MAX = 30;
export const BAR_STEP = 0.25;

const quarters = (n) => Math.round(n * 4);

// Tetto del calcolo dei dischi, uguale per kg e lb: il massimo più alto tra le due unità (2204,5). È solo una protezione
// del calcolo, che costa di più al crescere del peso; il campo del peso ha già il suo massimo per ogni unità.
const MAX_PLATES_WEIGHT = maxWeightInUnit(MAX_WEIGHT, 'lb');

// Dischi per lato, dal più grande, per caricare `weight` (totale) su un bilanciere da `barWeight` con i dischi `active`
// (nell'unità dell'utente, quantità senza limite). Il totale componibile più alto che non supera il peso; a parità di
// totale, la combinazione che usa i dischi più grandi (prima il più grande possibile, poi il secondo...).
// `status`: 'below_bar' (peso sotto il bilanciere), 'bar_only' (nessun disco da mettere: peso uguale al bilanciere, o
// più piccolo del disco più piccolo), 'plates'. `missing` è quanto manca al peso scritto (0 se è componibile).
// Peso o peso del bilanciere non numerici, o peso sopra il tetto del calcolo (il costo cresce col peso): null.
export function platesPerSide(weight, barWeight, active) {
  if (typeof weight !== 'number' || !Number.isFinite(weight) || weight > MAX_PLATES_WEIGHT) return null;
  if (typeof barWeight !== 'number' || !Number.isFinite(barWeight)) return null;
  if (weight < barWeight) return { status: 'below_bar', plates: [], missing: 0 };
  const sizes = [...new Set(active.map(quarters))].sort((a, b) => b - a);
  // Quarti per lato che si possono caricare al massimo (il piccolo scarto copre l'errore di virgola mobile)
  const limit = Math.floor((weight - barWeight) * 2 + 1e-9);
  // can[k][s]: s quarti si ottengono con i dischi dal k-esimo (il più grande di quelli rimasti) in giù
  const can = Array.from({ length: sizes.length + 1 }, () => new Uint8Array(limit + 1));
  can[sizes.length][0] = 1;
  for (let k = sizes.length - 1; k >= 0; k -= 1) {
    for (let s = 0; s <= limit; s += 1) can[k][s] = can[k + 1][s] || (s >= sizes[k] && can[k][s - sizes[k]]) ? 1 : 0;
  }
  let best = limit;
  while (!can[0][best]) best -= 1;
  const plates = [];
  for (let k = 0, rest = best; rest > 0;) {
    if (rest >= sizes[k] && can[k][rest - sizes[k]]) {
      plates.push(sizes[k] / 4);
      rest -= sizes[k];
    } else k += 1;
  }
  return {
    status: plates.length ? 'plates' : 'bar_only',
    plates,
    missing: Math.round((weight - barWeight - best / 2) * 100) / 100,
  };
}

// Dischi da sfilare e da infilare su un lato per passare dal carico `a` al carico `b` (liste dal più grande): si tengono fermi
// quelli interni in comune, perché per togliere un disco interno bisogna sfilare quelli fuori.
const plateMoves = (a, b) => {
  let common = 0;
  while (common < a.length && common < b.length && a[common] === b[common]) common += 1;
  return a.length + b.length - 2 * common;
};

const sumQuarters = (plates) => plates.reduce((total, plate) => total + quarters(plate), 0);

// Il carico `a` viene prima di `b`: prima il disco più grande possibile, poi il secondo... (a parità di totale non c'è un prefisso dell'altro)
const largerFirst = (a, b) => {
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) if (a[i] !== b[i]) return b[i] - a[i];
  return a.length - b.length;
};

// I carichi che una serie con il carico `own` (dischi più grandi) può avere al posto di `own`, a parità di totale: per ogni altro carico
// `others` con un totale diverso, ogni suo inizio (dall'interno) completato fino al totale con i dischi attivi non più grandi
// dell'ultimo disco dell'inizio, così il carico resta ordinato dal più grande. Si scarta ciò che non arriva esatto al totale e ciò in
// cui un disco diverso dal più grande attivo compare più di due volte per lato. `own` è sempre il primo.
function planCandidates(own, others, active, largest) {
  const target = sumQuarters(own);
  const found = new Map([[own.join(), own]]);
  others.forEach((other) => {
    if (sumQuarters(other) === target) return;
    for (let n = 1; n <= other.length; n += 1) {
      const start = other.slice(0, n);
      const rest = target - sumQuarters(start);
      if (rest < 0) break;
      let fill = [];
      if (rest > 0) {
        const done = platesPerSide(rest / 2, 0, active.filter((plate) => plate <= start[n - 1]));
        if (done.missing !== 0) continue;
        fill = done.plates;
      }
      const candidate = [...start, ...fill];
      const tooMany = candidate.some((plate) => plate !== largest && candidate.filter((p) => p === plate).length > 2);
      if (!tooMany && !found.has(candidate.join())) found.set(candidate.join(), candidate);
    }
  });
  return [own, ...[...found.values()].slice(1).sort(largerFirst)];
}

// I carichi di un esercizio, uno per ogni serie allenante, scelti per far cambiare meno dischi tra una serie e l'altra.
// `weights`: il peso previsto di ogni serie nell'unità mostrata, nell'ordine, `null` dove non c'è; `barWeight` e `active` come per
// platesPerSide. Restituisce una lista lunga uguale: i dischi per lato dal più grande, o `null` dove non c'è un peso, il peso non è
// calcolabile o non c'è nessun disco da mettere (`status` diverso da 'plates').
// Il totale per lato di ogni serie è quello di platesPerSide: cambia solo la combinazione. Per ogni serie i candidati sono il carico
// dei dischi più grandi e quelli che condividono l'inizio con il carico di un'altra serie (planCandidates). Si sceglie la sequenza
// con meno mosse tra serie consecutive (quelle senza carico si saltano; plateMoves), poi con meno dischi in tutto, poi la prima in
// ordine di dischi più grandi. Programmazione dinamica sulle serie, mai più mosse dei dischi più grandi.
export function planLoads(weights, barWeight, active) {
  const biggest = weights.map((weight) => {
    const result = weight === null ? null : platesPerSide(weight, barWeight, active);
    return result?.status === 'plates' ? result.plates : null;
  });
  // `loaded`: gli indici dei pesi che hanno un carico (le voci `null` si saltano)
  const loaded = biggest.map((load, i) => (load ? i : -1)).filter((i) => i >= 0);
  const plan = weights.map(() => null);
  if (!loaded.length) return plan;

  const largest = Math.max(...active);
  const distinct = [...new Map(loaded.map((i) => [biggest[i].join(), biggest[i]])).values()];
  const byLoad = new Map(distinct.map((load) => [load.join(), planCandidates(load, distinct, active, largest)]));
  const options = loaded.map((i) => byLoad.get(biggest[i].join()));

  // Da dove si parte non conta il passato. `k` è la posizione dentro `loaded` (la k-esima serie che ha un carico, non l'indice in `weights`:
  // con `[null, 100, 90]` la serie 0 è `weights[1]`). `costToEnd[k][c]`: costo minimo (mosse, poi dischi) dalla serie k in poi se la serie k
  // ha il candidato c; `nextPick[k][c]`: il candidato della serie dopo che ci arriva (il primo, in ordine di dischi più grandi, a parità di
  // costo), e -1 per l'ultima serie con un carico, che non ha una serie dopo
  const cheaper = (a, b) => a.moves < b.moves || (a.moves === b.moves && a.plates < b.plates);
  const costToEnd = [];
  const nextPick = [];
  for (let k = loaded.length - 1; k >= 0; k -= 1) {
    costToEnd[k] = [];
    nextPick[k] = [];
    options[k].forEach((load, c) => {
      let best = { moves: 0, plates: 0 };
      let pick = -1;
      if (k < loaded.length - 1) {
        options[k + 1].forEach((next, n) => {
          const cost = { moves: plateMoves(load, next) + costToEnd[k + 1][n].moves, plates: costToEnd[k + 1][n].plates };
          if (pick < 0 || cheaper(cost, best)) {
            best = cost;
            pick = n;
          }
        });
      }
      costToEnd[k][c] = { moves: best.moves, plates: best.plates + load.length };
      nextPick[k][c] = pick;
    });
  }
  // La scelta, dalla prima serie: il primo candidato che arriva al costo minimo, poi si segue `nextPick`
  let chosen = 0;
  options[0].forEach((_, c) => { if (cheaper(costToEnd[0][c], costToEnd[0][chosen])) chosen = c; });
  loaded.forEach((weightIndex, k) => {
    plan[weightIndex] = options[k][chosen];
    chosen = nextPick[k][chosen];
  });
  return plan;
}

const OTHER_UNIT = { kg: 'lb', lb: 'kg' };

// Peso di un bilanciere nell'altra unità, al quarto di unità e dentro i limiti di quell'unità
export function convertBarWeight(weight, from, to) {
  const converted = from === 'kg' ? kgToDisplay(weight, 'lb') : quarters(weight * LB_IN_KG) / 4;
  return Math.min(BAR_MAX[to], Math.max(BAR_STEP, converted));
}

// plate_setup dell'account (oggetto di sole differenze, o null) letto per un'unità: i dischi attivi, dal più grande, e i
// bilancieri (catalogo e poi personalizzati) con `key`, `custom` e `weight`; il personalizzato ha anche `name` e
// `converted` (vero se il suo peso è quello dell'altra unità convertito, perché in questa non è mai stato scritto)
export function readPlateSetup(setup, unit) {
  const mine = setup?.[unit];
  const theirs = setup?.[OTHER_UNIT[unit]];
  const plates = mine?.plates?.length ? [...mine.plates].sort((a, b) => b - a) : [...DEFAULT_PLATES[unit]];
  const catalog = CATALOG_BARS.map((key) => ({ key, custom: false, weight: mine?.bars?.[key] ?? DEFAULT_BAR_WEIGHTS[unit][key] }));
  const custom = (setup?.custom ?? []).map(({ id, name }) => {
    const own = mine?.bars?.[id];
    return {
      key: id,
      custom: true,
      name,
      weight: own ?? convertBarWeight(theirs?.bars?.[id], OTHER_UNIT[unit], unit),
      converted: own === undefined,
    };
  });
  return { plates, bars: [...catalog, ...custom] };
}

// Il contrario: dalla configurazione di un'unità (la forma di readPlateSetup, già modificata) all'oggetto di sole
// differenze da mandare al server, o null se è tutto predefinito. `setup` è quello dell'account: l'altra unità resta
// com'è (tolti i pesi dei personalizzati eliminati). Un personalizzato ancora convertito non scrive il peso in questa unità.
export function writePlateSetup(setup, unit, config) {
  const validBars = new Set([...CATALOG_BARS, ...config.bars.filter((bar) => bar.custom).map((bar) => bar.key)]);
  const mine = {};
  const defaultPlates = DEFAULT_PLATES[unit];
  const plates = [...new Set(config.plates)].sort((a, b) => b - a);
  if (plates.length !== defaultPlates.length || plates.some((plate) => !defaultPlates.includes(plate))) mine.plates = plates;
  const bars = {};
  config.bars.forEach(({ key, custom, weight, converted }) => {
    if (key === 'none' || converted) return;
    if (custom || weight !== DEFAULT_BAR_WEIGHTS[unit][key]) bars[key] = weight;
  });
  if (Object.keys(bars).length) mine.bars = bars;

  const theirs = { ...setup?.[OTHER_UNIT[unit]] };
  const theirBars = Object.fromEntries(Object.entries(theirs.bars ?? {}).filter(([key]) => validBars.has(key)));
  if (Object.keys(theirBars).length) theirs.bars = theirBars;
  else delete theirs.bars;

  const next = { [unit]: mine, [OTHER_UNIT[unit]]: theirs };
  const result = {};
  ['kg', 'lb'].forEach((u) => { if (Object.keys(next[u]).length) result[u] = next[u]; });
  const custom = config.bars.filter((bar) => bar.custom).map(({ key, name }) => ({ id: key, name }));
  if (custom.length) result.custom = custom;
  return Object.keys(result).length ? result : null;
}

// Il testo di un campo peso del bilanciere → numero (virgola o punto), o null se non è da 0,25 al massimo
// dell'unità a passi di 0,25
export function parseBarWeight(text, unit) {
  const s = String(text ?? '').trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(s)) return null;
  const n = Number(s.replace(',', '.'));
  return n >= BAR_STEP && n <= BAR_MAX[unit] && Number.isInteger(n * 4) ? n : null;
}

// Il nome di un bilanciere personalizzato senza gli spazi Unicode attorno, o null se non è valido: le stesse regole del
// server (backend/lib/plate_rules.php). Da 1 a 30 punti di codice; rifiutati i caratteri di controllo, i separatori di
// riga e di paragrafo, i surrogati isolati e i caratteri di formato (larghezza zero, inversione del testo...) tranne il
// joiner U+200D delle emoji composte; serve almeno un carattere visibile (non spazio, controllo, formato né segno
// combinante).
export function cleanBarName(text) {
  const name = String(text ?? '').replace(/^\p{Z}+|\p{Z}+$/gu, '');
  const length = [...name].length;
  const valid = length >= 1 && length <= CUSTOM_NAME_MAX
    && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]|(?!\u200D)\p{Cf}/u.test(name)
    && /[^\p{Z}\p{Cc}\p{Cf}\p{M}]/u.test(name);
  return valid ? name : null;
}

// Id del prossimo bilanciere personalizzato (c1, c2...) dato quelli già usati: mai uno già usato
export const nextCustomId = (ids) => `c${Math.max(0, ...ids.map((id) => Number(id.slice(1)))) + 1}`;

// Bilanciere predefinito per attrezzo (gym_exercises.equipment). Senza attrezzo (null) e macchina: nessun bilanciere.
// Manubri, cavi, corpo libero e kettlebell non hanno il calcolatore.
const DEFAULT_BAR_BY_EQUIPMENT = { bilanciere: 'olympic', multipower: 'smith', macchina: 'none' };
// La riga dei dischi in Focus c'è da subito per questi attrezzi; per gli altri solo dopo una scelta esplicita
const SHOWN_FROM_START = ['bilanciere', 'multipower'];

// Il bilanciere `key` c'è: è uno del catalogo o un personalizzato del plate_setup `setup` dell'account
export const barExists = (key, setup) => typeof key === 'string' && (CATALOG_BARS.includes(key) || (setup?.custom ?? []).some(({ id }) => id === key));

// Il bilanciere di un esercizio: { key, shown } o null se per quell'attrezzo non c'è il calcolatore. `exerciseBars` è la
// mappa dell'account (id esercizio → bilanciere), `setup` il suo plate_setup: una voce che punta a un bilanciere che non
// esiste si ignora. `shown`: la riga si vede da subito o c'è una scelta valida per questo esercizio.
export function exerciseBar(equipment, exerciseId, exerciseBars, setup) {
  const fallback = DEFAULT_BAR_BY_EQUIPMENT[equipment || 'macchina'];
  if (fallback === undefined) return null;
  const chosen = exerciseBars?.[exerciseId];
  const exists = barExists(chosen, setup);
  return { key: exists ? chosen : fallback, shown: exists || SHOWN_FROM_START.includes(equipment) };
}

// I dischi di un lato (come li dà platesPerSide, dal più grande) raggruppati per la lettura: da tre uguali in su un solo
// gruppo { plate, count } («3×20»); fino a due si ripetono, ognuno con count 1 («20 · 20»).
export function plateGroups(plates) {
  const groups = [];
  for (let i = 0; i < plates.length;) {
    let end = i;
    while (end < plates.length && plates[end] === plates[i]) end += 1;
    const run = end - i;
    if (run >= 3) groups.push({ plate: plates[i], count: run });
    else for (let n = 0; n < run; n += 1) groups.push({ plate: plates[i], count: 1 });
    i = end;
  }
  return groups;
}

// Cosa cambia sul bilanciere tra due carichi (due liste di dischi per lato, come le dà platesPerSide): `remove` i dischi da
// togliere dal primo, `add` quelli da mettere per arrivare al secondo, ognuno dal disco più grande. Le ripetizioni si contano:
// da [20, 20] a [20, 15, 5] si toglie un 20 e si aggiungono 15 e 5.
export function plateChange(from, to) {
  const take = (list, other) => {
    const rest = [...other];
    return list.filter((plate) => {
      const at = rest.indexOf(plate);
      if (at === -1) return true;
      rest.splice(at, 1);
      return false;
    });
  };
  const byLargest = (list) => list.sort((a, b) => b - a);
  return { remove: byLargest(take(from, to)), add: byLargest(take(to, from)) };
}
