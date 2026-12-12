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

const quarters = (n) => Math.round(n * 4);

// Dischi per lato, dal più grande, per caricare `weight` (totale) su un bilanciere da `barWeight` con i dischi `active`
// (nell'unità dell'utente, quantità senza limite). Il totale componibile più alto che non supera il peso; a parità di
// totale, la combinazione che usa i dischi più grandi (prima il più grande possibile, poi il secondo...).
// `status`: 'below_bar' (peso sotto il bilanciere), 'bar_only' (nessun disco da mettere: peso uguale al bilanciere, o
// più piccolo del disco più piccolo), 'plates'. `missing` è quanto manca al peso scritto (0 se è componibile).
// Peso non numerico: null.
export function platesPerSide(weight, barWeight, active) {
  if (typeof weight !== 'number' || !Number.isFinite(weight)) return null;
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
