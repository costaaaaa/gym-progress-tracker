// Screenshot full page di tutte le pagine principali con API finte e orologio fisso.
// Uso: node shots.mjs <cartella-output> [porta]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [, , outName = 'before', port = '4181', onlyArg] = process.argv;
// Terzo parametro facoltativo: elenco di nomi (separati da virgola) delle sole schermate da scattare
const only = onlyArg ? new Set(onlyArg.split(',')) : null;
const want = (...names) => !only || names.some((name) => only.has(name));
// Nomi delle schermate di ogni flusso: una sola lista, usata sia da want(...) sia da snap(...)
const FOCUS_SHOTS = {
  scelta: 'focus-scelta-giorno',
  recupero: 'focus-recupero',
  allenamento: 'focus-allenamento',
  riscaldamento: 'focus-riscaldamento',
  riepilogo: 'focus-riepilogo',
};
// Il Focus con serie fatte (#223): peso e ripetizioni sotto i pallini. `poche`: cinque serie, tre fatte (una con il decimale), una
// saltata e la quinta in corso; `molte`: due di riscaldamento e otto allenanti, tutte fatte tranne l'ultima, con un peso a tre cifre
const DONE_SETS_SHOTS = {
  poche: { shot: 'focus-serie-fatte', plans: 'serie-fatte' },
  molte: { shot: 'focus-serie-fatte-molte', plans: 'serie-fatte-molte' },
  // La finestra «Serie fatte» aperta, con il modulo di correzione sulla prima serie (stessa scheda di `poche`)
  correggi: { shot: 'focus-serie-fatte-correggi', plans: 'serie-fatte' },
};
// La riga del peso suggerito del Focus (#235), nei tre casi: sali con il numero, resta, sali di uno scatto (senza numero), più il peso scritto diverso dal suggerito
const SUGGESTED_SHOTS = {
  sali: 'focus-peso-suggerito-sali',
  resta: 'focus-peso-suggerito-resta',
  scatto: 'focus-peso-suggerito-scatto',
  cambiato: 'focus-peso-suggerito-cambiato', // il peso scritto è diverso dal suggerito: «Suggerito 57,5 kg · Usa · Perché?»
  menoSerie: 'focus-peso-suggerito-meno-serie', // la finestra aperta: il «resta» c'è solo perché la scheda ha più serie
};
// La finestra «Dischi» del menu «⋯» di Focus (#149), sulla panca (bilanciere, Olimpico): 100 kg si compone con i dischi attivi, 101 no
// («manca 1 kg»); l'editor «Bilancieri e dischi» si apre dalla finestra
const PLATES_SHOTS = { cento: 'focus-dischi-100', centouno: 'focus-dischi-101', editor: 'focus-dischi-editor' };
// La riga dei dischi sotto i campi e nel recupero (#149), sulla panca (bilanciere): con il peso suggerito, con un peso scritto diverso («Usa»),
// con un peso che non si compone («manca 1 kg»), la finestra «Dischi» con la sezione «Perché» e il recupero con i dischi da togliere
const PLATES_LINE_SHOTS = {
  suggerito: 'focus-dischi-riga-suggerito',
  usa: 'focus-dischi-riga-usa',
  manca: 'focus-dischi-riga-manca',
  perche: 'focus-dischi-perche',
  recupero: 'focus-dischi-recupero',
};
// La finestra «Dischi» con il carico pensato (#149): la panca con i pesi previsti 100, 90, 90 kg, aperta sulla prima serie (20 · 15 · 5) con la riga che spiega
const PLATES_PLANNED_SHOT = 'focus-dischi-carico-pensato';
// La tabella delle percentuali del 1RM (#149), nella finestra di Focus (menu «⋯» sulla panca) e in quella della pagina dell'esercizio in Progressi
const PERCENT_SHOTS = { focus: 'focus-percentuali', progressi: 'progressi-percentuali' };
// `giorni` è la pagina di una scheda in modifica (tutti i comandi); gli altri sono i dialog aperti da lì
const PLAN_EDITOR_SHOTS = {
  giorni: 'allenamenti-piani-giorni',
  aggiungiCompatto: 'allenamenti-piani-aggiungi-compatto',
  aggiungiLista: 'allenamenti-piani-aggiungi-lista',
  modificaLista: 'allenamenti-piani-modifica-lista',
};
// Pagina di una scheda ricca in modifica: giorni con più di 4 esercizi, giorno vuoto, nome lungo
const PLANS_OPEN_SHOT = 'allenamenti-piani-pagina-ricche-modifica';
const base = `http://localhost:${port}`;
const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), outName);
mkdirSync(outDir, { recursive: true });

const NOW = Date.parse('2026-10-23T10:00:00+02:00');
// Giorno locale (Europe/Rome) dell'orologio fisso, yyyy-MM-dd
const TODAY = new Date(NOW).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
const DAY = 86400000;
const isoDay = (offset) => new Date(NOW + offset * DAY).toISOString().slice(0, 10);
// Istante ISO con Z, come lo manda il server (deadline di email_verification)
const isoInstant = (offset, time) => `${isoDay(offset)}T${time}Z`;
const stamp = (offset, time) => `${isoDay(offset)} ${time}`;
const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

// Serie pianificate: `warmups` di riscaldamento, poi una serie allenante per riga { min, max, failure, technique }
const planned = (warmups, rows) => [
  ...Array.from({ length: warmups }, () => ({ kind: 'warmup', reps_min: null, reps_max: null, to_failure: false, intensity_technique: null })),
  ...rows.map(({ min = null, max = null, failure = false, technique = null }) => ({
    kind: 'working', reps_min: min, reps_max: failure ? null : max, to_failure: failure, intensity_technique: technique,
  })),
].map((set, i) => ({ set_number: i + 1, ...set }));
const times = (n, row) => Array.from({ length: n }, () => row);
const exercise = (id, exercise_id, exercise_name, planned_sets, muscle_group) =>
  ({ id, exercise_id, exercise_name, planned_sets, rest: 90, muscle_group });
const plan = {
  id: 5, name: 'Push Pull', description: 'Spinta e trazione, tre allenamenti a settimana', is_active: true,
  days: [
    { id: 1, name: 'Spinta', exercises: [exercise(9, 3, 'Panca piana', planned(1, [...times(2, { min: 8, max: 10 }), { min: 8, max: 10, technique: 'Drop Set (Stripping)' }]), 'petto'), exercise(10, 4, 'Croci', planned(0, times(3, { min: 12, max: 12 })), 'petto')] },
    { id: 2, name: 'Trazione', exercises: [exercise(11, 5, 'Trazioni', planned(0, [{ min: 12, max: 12 }, { min: 10, max: 10 }, { min: 6, failure: true, technique: 'Rest Pause' }]), 'schiena'), exercise(12, 6, 'Rematore con bilanciere', planned(2, times(4, { min: 8, max: 10 })), 'schiena')] },
  ],
};
const planInactive = {
  id: 6, name: 'Gambe e core', description: 'Blocco di forza sulle gambe', is_active: false,
  days: [{ id: 3, name: 'Gambe', exercises: [exercise(13, 7, 'Squat', planned(0, times(5, { min: 5, max: 5 })), 'quadricipiti'), exercise(14, 8, 'Stacco da terra', planned(0, [{ failure: true }]), 'femorali')] }],
};

// Schede più ricche per i controlli sull'elenco e sulla pagina (scelta `plans: 'ricche'`) e per il Focus con un giorno solo
const day = (id, name, exercises) => ({ id, name, exercises });
let nextExerciseId = 100;
const ex = (name, sets, group = 'petto') => {
  const id = nextExerciseId;
  nextExerciseId += 1;
  return exercise(id, id, name, sets, group);
};
const std = planned(0, times(3, { min: 8, max: 10 }));
const richPlans = [
  {
    id: 5, name: 'Push Pull Legs', description: 'Tre giorni a settimana', is_active: true,
    days: [
      day(1, 'Push', [
        ex('Panca piana', planned(2, times(3, { min: 6, max: 8 }))),
        ex('Distensioni con manubri su panca inclinata a 30°', std),
        ex('Lento avanti', std, 'spalle'),
        ex('Alzate laterali', planned(0, [...times(2, { min: 12, max: 15 }), { failure: true }]), 'spalle'),
        ex('Croci ai cavi', std),
        ex('French press', std, 'tricipiti'),
      ]),
      day(2, 'Pull', [
        ex('Trazioni alla sbarra', planned(1, times(4, { min: 6, max: 8 })), 'schiena'),
        ex('Rematore con bilanciere', std, 'schiena'),
        ex('Lat machine presa stretta', planned(0, times(3, { min: 10, max: 12 })), 'schiena'),
        ex('Curl con manubri', planned(0, times(3, { min: 10, max: 12 })), 'bicipiti'),
      ]),
      day(3, 'Gambe', [ex('Squat', planned(3, times(4, { min: 5, max: 5 })), 'quadricipiti')]),
      day(4, 'Giorno 4', []),
    ],
  },
  { id: 6, name: 'Full body', description: '', is_active: false, days: [day(11, 'Giorno 1', [ex('Squat', std, 'quadricipiti'), ex('Panca piana', std)])] },
  {
    id: 7, name: 'Upper Lower', description: 'Quattro giorni, parte alta e parte bassa', is_active: false,
    days: [day(21, 'Upper', [ex('Panca piana', std), ex('Rematore con bilanciere', std, 'schiena')]), day(22, 'Lower', [ex('Squat', std, 'quadricipiti')])],
  },
  {
    id: 8, name: 'PPL x2', description: 'Sei giorni, ogni gruppo due volte', is_active: false,
    days: Array.from({ length: 6 }, (_, i) => day(30 + i, `Giorno ${i + 1}`, [ex('Panca piana', std), ex('Squat', std, 'quadricipiti'), ex('Curl con manubri', std, 'bicipiti')])),
  },
  { id: 9, name: 'Nuova scheda', description: '', is_active: false, days: [] },
];
// Scheda attiva con un giorno solo: con esercizi (preselezionato) o ancora vuoto (appena creata)
const oneDayPlan = (exercises) => [{ id: 5, name: 'La mia scheda', description: '', is_active: true, days: [day(1, 'Giorno 1', exercises)] }];
// Schede del piano Gratis (limiti: 2 schede, 4 giorni per scheda). `read_only` come lo manda read_plans.php
const gratisPlan = (id, name, days, extra = {}) => ({ id, name, description: '', is_active: id === 1, days, read_only: false, ...extra });
const gratisDays = (base, n) => Array.from({ length: n }, (_, i) => day(base + i, `Giorno ${i + 1}`, [ex('Panca piana', std), ex('Squat', std, 'quadricipiti')]));
const PLAN_SETS_GRATIS = {
  schede: [
    // come le manda il server: con troppe schede sono tutte in sola lettura
    gratisPlan(1, 'Push Pull', gratisDays(10, 2), { read_only: true, read_only_reason: 'plans_over_limit' }),
    gratisPlan(2, 'Full body', gratisDays(20, 1), { read_only: true, read_only_reason: 'plans_over_limit' }),
    gratisPlan(3, 'Upper Lower', gratisDays(30, 2), { read_only: true, read_only_reason: 'plans_over_limit' }),
  ],
  giorni: [gratisPlan(1, 'PPL x2', gratisDays(10, 6), { read_only: true, read_only_reason: 'days_over_limit' })],
  limite: [gratisPlan(1, 'Push Pull', gratisDays(10, 2)), gratisPlan(2, 'Full body', gratisDays(20, 1))],
  nuova: [gratisPlan(1, 'Push Pull', gratisDays(10, 2))],
  elimina: [gratisPlan(1, 'Push Pull', gratisDays(10, 3))],
};
// Peso suggerito (#148): un giorno con la panca (bilanciere, 8-10) e le croci alla macchina (12). Con lo storico di `UTENTI.suggerito`:
// panca 55 x 10, 60 x 10, 62,5 x 8 -> «+2,5 kg rispetto all'ultima volta» (57,5), poi 62,5, poi «Stesso peso dell'ultima volta» (62,5);
// croci 30 x 12 -> «Sali di uno scatto»; rematore 50 x 10 due volte contro tre serie in scheda -> «Stesso peso» per le serie mancanti
const SUGGERITO_PLAN = oneDayPlan([
  { ...exercise(1, 3, 'Panca piana', planned(0, times(3, { min: 8, max: 10 })), 'petto'), equipment: 'bilanciere' },
  { ...exercise(2, 4, 'Croci', planned(0, times(3, { min: 12, max: 12 })), 'petto'), equipment: 'macchina' },
  { ...exercise(3, 6, 'Rematore con bilanciere', planned(0, times(3, { min: 8, max: 10 })), 'schiena'), equipment: 'bilanciere' },
]);
// Carico pensato (#149): la panca (bilanciere, 3 serie da 5) e lo storico 100, 90, 90 kg a 4 ripetizioni: restano, quindi i pesi previsti
// sono 100, 90, 90 e il piano dei dischi è 20 · 15 · 5, 20 · 15, 20 · 15
const CARICO_PLAN = oneDayPlan([
  { ...exercise(1, 3, 'Panca piana', planned(0, times(3, { min: 5, max: 5 })), 'petto'), equipment: 'bilanciere' },
]);
// Scheda attiva con nomi di giorno lunghi, come quello più lungo (LONGEST_DAY): a 320 px vanno a capo da soli, a 390 px il più lungo sta su una riga
const LONGEST_DAY = 'Giovedì · Dorso + Femorali + Bicipiti';
const longNamesPlan = [{
  id: 5, name: 'Scheda a 4 giorni', description: '', is_active: true,
  days: [
    day(1, 'Lunedì · Petto + Spalle + Tricipiti', [ex('Panca piana', std)]),
    day(2, 'Martedì · Gambe', [ex('Squat', std, 'quadricipiti')]),
    day(3, LONGEST_DAY, [ex('Rematore con bilanciere', std, 'schiena')]),
    day(4, 'Venerdì · Full body', [ex('Stacco da terra', std, 'femorali')]),
  ],
}];
// Esercizi con nomi che lo storico finto non ha: niente peso suggerito, la schermata mostra solo i pallini
const DONE_SETS_PLAN = oneDayPlan([ex('Distensioni con manubri su panca inclinata', planned(0, times(5, { min: 8, max: 10 })))]);
const DONE_SETS_MANY_PLAN = oneDayPlan([ex('Squat con bilanciere', planned(2, times(8, { min: 5, max: 10 })), 'quadricipiti')]);
const PLAN_SETS = {
  'serie-fatte': DONE_SETS_PLAN,
  'serie-fatte-molte': DONE_SETS_MANY_PLAN,
  ricche: richPlans,
  'nomi-lunghi': longNamesPlan,
  suggerito: SUGGERITO_PLAN,
  'carico-pensato': CARICO_PLAN,
  'un-giorno': oneDayPlan([ex('Panca piana', std), ex('Squat', std, 'quadricipiti')]),
  'un-giorno-vuoto': oneDayPlan([]),
  ...Object.fromEntries(Object.entries(PLAN_SETS_GRATIS).map(([k, v]) => [`gratis-${k}`, v])),
};

const CATALOG = [
  { id: 3, name: 'Panca piana', name_it: 'Panca piana', name_en: 'Bench press', muscle_group: 'petto' },
  { id: 4, name: 'Croci', name_it: 'Croci', name_en: 'Dumbbell fly', muscle_group: 'petto' },
  { id: 5, name: 'Trazioni', name_it: 'Trazioni', name_en: 'Pull-up', muscle_group: 'schiena' },
  { id: 6, name: 'Rematore con bilanciere', name_it: 'Rematore con bilanciere', name_en: 'Barbell row', muscle_group: 'schiena' },
  { id: 7, name: 'Squat', name_it: 'Squat', name_en: 'Squat', muscle_group: 'quadricipiti' },
  { id: 8, name: 'Stacco da terra', name_it: 'Stacco da terra', name_en: 'Deadlift', muscle_group: 'femorali' },
];

// Catalogo con gli attrezzi (scelta `catalog: 'completo'`), per «Tutti gli esercizi» e per la tabella delle percentuali in Progressi
// (la panca è a bilanciere: passo di 2,5 kg); ha anche un esercizio personale in revisione.
// A parte, perché gli attrezzi cambierebbero anche i dialog degli altri flussi.
const EQUIPMENT_BY_ID = { 3: 'bilanciere', 4: 'manubri', 5: 'corpo_libero', 6: 'bilanciere', 7: 'bilanciere', 8: 'bilanciere' };
const CATALOG_COMPLETO = [
  ...CATALOG.map((e) => ({ ...e, equipment: EQUIPMENT_BY_ID[e.id], is_mine: false, status: 'approved' })),
  { id: 9, name: 'Distensioni con manubri', name_it: 'Distensioni con manubri', name_en: 'Dumbbell press', muscle_group: 'petto', equipment: 'manubri', is_mine: false, status: 'approved' },
  { id: 10, name: 'Croci ai cavi', name_it: 'Croci ai cavi', name_en: 'Cable fly', muscle_group: 'petto', equipment: 'cavi', is_mine: false, status: 'approved' },
  { id: 11, name: 'Lat machine', name_it: 'Lat machine', name_en: 'Lat pulldown', muscle_group: 'schiena', equipment: 'cavi', is_mine: false, status: 'approved' },
  { id: 12, name: 'Pressa orizzontale', name_it: 'Pressa orizzontale', name_en: 'Leg press', muscle_group: 'quadricipiti', equipment: 'macchina', is_mine: false, status: 'approved' },
  { id: 13, name: 'Squat bulgaro', name_it: 'Squat bulgaro', name_en: 'Bulgarian split squat', muscle_group: 'quadricipiti', equipment: 'manubri', is_mine: false, status: 'approved' },
  { id: 14, name: 'Alzate laterali', name_it: 'Alzate laterali', name_en: 'Lateral raise', muscle_group: 'spalle', equipment: 'manubri', is_mine: false, status: 'approved' },
  { id: 15, name: 'Squat con pausa', name_it: 'Squat con pausa', name_en: 'Pause squat', muscle_group: 'quadricipiti', equipment: 'bilanciere', is_mine: true, status: 'pending' },
];

// Ogni serie ha il suo `id`, come le manda read.php (da lì la pagina di un allenamento rende le righe toccabili per correggerle)
let nextSetId = 5000;
const set = (n, weight, reps) => ({ id: nextSetId++, set_number: n, weight, reps: String(reps) });
const HISTORY = Array.from({ length: 12 }, (_, i) => ({
  id: 200 - i,
  date: isoDay(-(i * 3 + 1)),
  // l'istante da cui i Progressi contano i giorni: senza, "ultimo NaN gg fa" e ogni esercizio risulta "Nuovo"
  started_at: `${isoDay(-(i * 3 + 1))}T16:00:00.000Z`,
  notes: '',
  exercises: [
    { exercise_id: 3, name: 'Panca piana', sets: [set(1, round(55 + i * 1.25), 8), set(2, round(60 + i * 1.25), 8), set(3, round(62.5 + i * 1.25), 6)] },
    { exercise_id: 6, name: 'Rematore con bilanciere', sets: [set(1, round(45 + i), 10), set(2, round(47.5 + i), 8)] },
    { exercise_id: 7, name: 'Squat', sets: [set(1, round(80 + i * 1.5), 5), set(2, round(85 + i * 1.5), 5)] },
  ],
}));

// Pagina di un esercizio: 12 sessioni di panca in cui il carico sale a ogni allenamento (la più recente è la più pesante),
// quindi il grafico sale e ogni sessione dopo la prima è un record. Stessi giorni e stessi altri esercizi di HISTORY.
const SALITA = HISTORY.map((workout, i) => ({
  ...workout,
  exercises: workout.exercises.map((ex) => (ex.exercise_id === 3
    ? { ...ex, sets: [set(1, round(55 + (11 - i) * 1.25), 8), set(2, round(60 + (11 - i) * 1.25), 8), set(3, round(62.5 + (11 - i) * 1.25), 6)] }
    : ex)),
}));

// Storico: due mesi (ottobre e settembre). `250` ha il giorno della scheda e un record vero (la panca più pesante
// di tutti), `249` non ha il giorno della scheda, `248` non ha la durata; gli altri due sono i più vecchi
const storicoWorkout = (id, offset, time, day, duration, exercises) => ({
  id, date: stamp(offset, time), time_zone: null, started_at: `${isoDay(offset)}T${time}.000Z`, duration_seconds: duration,
  notes: '', health_written: false, day_id: day ? 1 : null, day_name: day, exercises,
});
const STORICO = [
  storicoWorkout(250, -1, '18:30:00', 'Push A', 3720, [
    { exercise_id: 3, name: 'Panca piana', sets: [set(1, 80, 5), set(2, 80, 5), set(3, 77.5, 6)] },
    { exercise_id: 8, name: 'Croci ai cavi', sets: [set(1, 20, 12), set(2, 20, 10)] },
  ]),
  storicoWorkout(249, -4, '09:15:00', null, 2700, [
    { exercise_id: 7, name: 'Squat', sets: [set(1, 100, 5), set(2, 100, 5)] },
  ]),
  storicoWorkout(248, -8, '19:00:00', 'Gambe', null, [
    { exercise_id: 3, name: 'Panca piana', sets: [set(1, 72.5, 8), set(2, 72.5, 8)] },
    { exercise_id: 7, name: 'Squat', sets: [set(1, 95, 5), set(2, 95, 5)] },
  ]),
  storicoWorkout(247, -33, '18:00:00', 'Push A', 3300, [
    { exercise_id: 3, name: 'Panca piana', sets: [set(1, 70, 8), set(2, 70, 8)] },
  ]),
  storicoWorkout(246, -37, '17:45:00', null, 2400, [
    { exercise_id: 7, name: 'Squat', sets: [set(1, 90, 5)] },
  ]),
];

const BODY = Array.from({ length: 10 }, (_, i) => ({
  id: 300 + i,
  date: isoDay(-7 * (9 - i)),
  weight: round(82 - i * 0.3),
  body_fat_percentage: round(17.5 - i * 0.2),
  muscle_mass_percentage: round(40 + i * 0.15),
  chest_size: round(104 + i * 0.2),
  waist_size: round(86 - i * 0.3),
  arm_size: round(36.5 + i * 0.1),
  leg_size: round(58 + i * 0.1),
}));

const recovery = {
  petto: { status: 'PRONTO', ready_at: null },
  glutei: { status: 'PRONTO', ready_at: null },
  schiena: { status: 'IN RECUPERO', ready_at: stamp(1, '08:00:00') },
  spalle: { status: 'IN RECUPERO', ready_at: stamp(1, '08:00:00') },
  quadricipiti: { status: 'AFFATICATO', ready_at: stamp(2, '08:00:00') },
  femorali: { status: 'AFFATICATO', ready_at: stamp(3, '08:00:00') },
};

const GROUP_ROWS = [
  { rank: 1, username: 'atleta_2', is_me: false, workouts: 3, goal: 3, volume_kg: 5420, adherence: 1 },
  { rank: 2, username: 'atleta_demo', is_me: true, workouts: 2, goal: 3, volume_kg: 4820, adherence: 0.67 },
  { rank: 3, username: 'atleta_3', is_me: false, workouts: 1, goal: 3, volume_kg: 1980, adherence: 0.33 },
];

// Piano dell'account: `pro` (default, come Plus/Pro: nessun tetto) o `gratis` (tetti del piano Gratis)
const LIMITS = {
  pro: { plans: 50, days_per_plan: 7, personal_exercises: 30 },
  gratis: { plans: 2, days_per_plan: 4, personal_exercises: 10 },
};
// Stati della conferma email: da confermare (5 giorni a scadere), confermata, cambio in attesa, bloccato
const EMAIL_STATES = {
  'da-confermare': { email_verified: false, email_verification: { deadline: isoInstant(5, '10:00:00'), blocked: false, days_left: 5 }, pending_email: null },
  confermata: { email_verified: true, email_verification: { deadline: null, blocked: false, days_left: null }, pending_email: null },
  'cambio-in-attesa': { email_verified: true, email_verification: { deadline: null, blocked: false, days_left: null }, pending_email: 'nuovo@example.com' },
  bloccato: { email_verified: false, email_verification: { deadline: isoInstant(-1, '10:00:00'), blocked: true, days_left: 0 }, pending_email: null },
};
// Livello dell'account (`tierState`): `plus` (codice applicato, scade il 15/02/2027), `attesa` (Gratis, Plus in
// attesa della conferma), `missed` (Gratis, codice non applicato), `gratis` (Gratis senza codice)
const TIER_STATES = {
  plus: { tier: 'plus', tier_until: '2027-02-15T23:00:00Z', tier_last_day: '2027-02-15', signup_code: { status: 'applied', tier: 'plus', duration_days: 90 } },
  attesa: { tier: 'free', tier_until: null, tier_last_day: null, signup_code: { status: 'pending', tier: 'plus', duration_days: 90 } },
  missed: { tier: 'free', tier_until: null, tier_last_day: null, signup_code: { status: 'missed', tier: 'plus', duration_days: 90 } },
  gratis: { tier: 'free', tier_until: null, tier_last_day: null, signup_code: null },
};
// Preferenze dei dischi dei dati finti: «personalizzati» toglie l'1,25 e accende il 25 e il 2, l'EZ è a 12 kg, un bilanciere ha il peso
// in kg e un altro solo in lb (nella finestra in kg si vede convertito)
const PLATE_SETUPS = {
  personalizzati: {
    kg: { plates: [25, 20, 15, 10, 5, 2.5, 2], bars: { ez: 12, c1: 8 } },
    lb: { bars: { c2: 35 } },
    custom: [{ id: 'c1', name: 'Bilanciere di casa' }, { id: 'c2', name: 'Bar della palestra' }],
  },
};
const user = ({ admin, gratis, email, tierState, modules, plates }) => ({
  ...(EMAIL_STATES[email ?? 'confermata']),
  success: true, id: 1, username: 'atleta_demo', email: 'atleta@example.com',
  created_at: stamp(-900, '10:00:00'), password_changed_at: stamp(-140, '09:00:00'),
  age: 34, gender: 'M', experience_years: 4, birth_date: '1992-05-14', training_start_date: '2022-01-10',
  rest_timer_enabled: true, locale: 'it', language: 'it', features: [], is_admin: admin,
  tier: gratis ? 'free' : 'pro', tier_until: null, tier_last_day: null, signup_code: null,
  ...(tierState ? TIER_STATES[tierState] : {}),
  limits: gratis ? LIMITS.gratis : LIMITS.pro,
  ...(modules ? { modules } : {}),
  ...(plates ? { plate_setup: PLATE_SETUPS[plates], exercise_bars: {} } : {}),
});

// Codici di registrazione per la sezione admin (nomi e assegnatari inventati)
const CODE_ROWS = [
  { id: 1, code: 'AMICI-90', tier: 'plus', duration_days: 90, forever: false, max_uses: 10, last_day: '2027-03-15', expired: false, enabled: true, assignee: 'Luca', seats_taken: 3, registered: 3, confirmed: 2, missed: 0, created_at: '2026-10-01T10:00:00Z', updated_at: '2026-10-01T10:00:00Z' },
  { id: 2, code: 'TESTER', tier: 'pro', duration_days: null, forever: true, max_uses: 2, last_day: null, expired: false, enabled: true, assignee: 'Marta', seats_taken: 1, registered: 1, confirmed: 1, missed: 0, created_at: '2026-10-05T10:00:00Z', updated_at: '2026-10-05T10:00:00Z' },
  { id: 3, code: 'PRIMAVERA-26', tier: 'plus', duration_days: 30, forever: false, max_uses: 5, last_day: '2026-10-01', expired: true, enabled: false, assignee: null, seats_taken: 0, registered: 0, confirmed: 0, missed: 0, created_at: '2026-09-01T10:00:00Z', updated_at: '2026-09-01T10:00:00Z' },
];
const CODE_USES = [
  { username: 'atleta_2', account_deleted: false, status: 'applied', created_at: '2026-10-10T09:00:00Z', applied_at: '2026-10-10T09:30:00Z' },
  { username: 'atleta_3', account_deleted: false, status: 'pending', created_at: '2026-10-20T09:00:00Z', applied_at: null },
  { username: null, account_deleted: true, status: 'pending', created_at: '2026-10-21T09:00:00Z', applied_at: null },
];
const signupCodes = ({ url }) => {
  const id = new URL(url).searchParams.get('id');
  if (id) return { success: true, code: CODE_ROWS.find((c) => c.id === Number(id)), uses: CODE_USES, page: 1, per_page: 20, total: CODE_USES.length, pages: 1 };
  return { success: true, codes: CODE_ROWS, page: 1, per_page: 20, total: CODE_ROWS.length, pages: 1 };
};

// Controllo anticipato della registrazione: `codice` = 'ok' (Plus 90 giorni), 'errore' (non valido)
const checkAvailability = ({ codice }) => {
  if (codice === 'errore') return { __status: 400, success: false, code: 'signup_code_invalid', message: 'Il codice di registrazione non è valido.', field: 'signup_code' };
  return { success: true, username_taken: false, email_taken: false, ...(codice === 'ok' ? { signup_code: { usable: true, tier: 'plus', duration_days: 90 } } : {}) };
};

// Un traguardo del profilo: `giornoSblocco` è il giorno dello sblocco contato da oggi (-40 = quaranta giorni fa);
// senza, è bloccato
const traguardo = (key, category, label, threshold, giornoSblocco) => {
  const bloccato = giornoSblocco === undefined;
  return { key, category, label, threshold, unlocked_at: bloccato ? null : stamp(giornoSblocco, '18:00:00'), locked: bloccato };
};

// Utenti dei dati finti: `attivo` è l'utente di tutte le pagine, `un-allenamento` ha un solo allenamento nello storico
// (ogni esercizio è "Nuovo" nei Progressi), `progressi` anche (la panca sale a ogni allenamento). `nuovo` risponde come un account vuoto
// (livello 1, nessuna streak, nessun gruppo, muscoli mai allenati). È scritto per esteso e non parte da
// `attivo`; prende solo l'elenco dei traguardi da `PROFILE_ATTIVO`, tutti bloccati.
const PROFILE_ATTIVO = {
  success: true, level: 7, total_xp: 3140, xp_into_level: 340, xp_for_next_level: 600,
  lifetime_volume_kg: 184250, total_sessions: 58, longest_streak: 5,
  exercises: [
    { exercise_id: 3, name: 'Panca piana', level: 6, xp: 820 },
    { exercise_id: 6, name: 'Rematore con bilanciere', level: 5, xp: 610 },
    { exercise_id: 7, name: 'Squat', level: 4, xp: 430 },
  ],
  // Il catalogo di backend/lib/gamification_rules.php (la pagina Livelli non mostra quelli di forza), con gli sbloccati
  // coerenti con i numeri sopra: 58 sessioni, 184.250 kg, 5 settimane di fila. Il primo bloccato di ogni categoria è il «Prossimo»
  achievements: [
    traguardo('sessions_10', 'sessions', 'Prime 10 sessioni', 10, -200),
    traguardo('sessions_50', 'sessions', '50 sessioni', 50, -40),
    traguardo('sessions_100', 'sessions', 'Centurione', 100),
    traguardo('sessions_250', 'sessions', '250 sessioni', 250),
    traguardo('tonnage_auto', 'tonnage', '1,5 t — automobile', 1500, -180),
    traguardo('tonnage_elephant', 'tonnage', '6 t — elefante', 6000, -150),
    traguardo('tonnage_bus', 'tonnage', '15 t — autobus', 15000, -120),
    traguardo('tonnage_tank', 'tonnage', '60 t — carro armato', 60000, -90),
    traguardo('tonnage_whale', 'tonnage', '150 t — balenottera azzurra', 150000, -45),
    traguardo('tonnage_iss', 'tonnage', '420 t — Stazione Spaziale', 420000),
    traguardo('tonnage_shuttle', 'tonnage', '2.000 t — Space Shuttle', 2000000),
    traguardo('tonnage_eiffel', 'tonnage', '7.300 t — Torre Eiffel', 7300000),
    traguardo('streak_4', 'streak', '4 settimane consecutive', 4, -30),
    traguardo('streak_8', 'streak', '8 settimane consecutive', 8),
    traguardo('streak_12', 'streak', '12 settimane consecutive', 12),
    traguardo('streak_24', 'streak', '24 settimane consecutive', 24),
  ],
};
const SUGGERITO_HISTORY = [{
  ...HISTORY[0],
  exercises: [
    { exercise_id: 3, name: 'Panca piana', sets: [set(1, 55, 10), set(2, 60, 10), set(3, 62.5, 8)] },
    { exercise_id: 4, name: 'Croci', sets: [set(1, 30, 12), set(2, 30, 12), set(3, 30, 12)] },
    { exercise_id: 6, name: 'Rematore con bilanciere', sets: [set(1, 50, 10), set(2, 50, 10)] },
  ],
}];
const CARICO_HISTORY = [{
  ...HISTORY[0],
  exercises: [{ exercise_id: 3, name: 'Panca piana', sets: [set(1, 100, 4), set(2, 90, 4), set(3, 90, 4)] }],
}];
const ATTIVO = {
  history: HISTORY,
  plans: [plan, planInactive],
  weekly: { workouts: 2, kg: 4820, reps: 118 },
  // I sette cerchi della settimana, da lunedì a domenica come `week_days` del server: la settimana di oggi (ven 23) ha
  // l'allenamento di lunedì 19 e quello di giovedì 22 (i primi due di HISTORY), quindi «2 di 3 allenamenti»
  weekDays: [true, false, false, true, false, false, false],
  // Serie della settimana per muscolo (53, contro 48 la settimana scorsa a quest'ora e 61 intera): nove muscoli con serie e tre a
  // zero. Il recupero è quello di `recovery` (pronto, in recupero, affaticato); i muscoli senza voce restano «nessun dato»
  sets: {
    week: { petto: 12, schiena: 10, spalle: 6, bicipiti: 4, tricipiti: 3, addome: 0, quadricipiti: 8, femorali: 5, glutei: 3, adduttori: 2, abduttori: 0, polpacci: 0 },
    previous_to_date: { petto: 8, schiena: 8, spalle: 4, bicipiti: 4, tricipiti: 3, addome: 3, quadricipiti: 9, femorali: 4, glutei: 3, adduttori: 0, abduttori: 0, polpacci: 2 },
    previous_total: 61,
  },
  recovery,
  streak: { current_streak_weeks: 3, longest_streak_weeks: 5, this_week: { count: 2, goal: 3, completed: false } },
  profile: PROFILE_ATTIVO,
  groups: [
    { id: 1, name: 'Palestra Esempio', type: 'gym', members_count: 4, my_role: 'owner' },
    { id: 2, name: 'Amici del sabato', type: 'friends', members_count: 3, my_role: 'member' },
  ],
};
// I muscoli di MUSCLE_GROUPS (src/utils/recoveryGroups.js): il file non si importa da Node (import senza estensione)
const MUSCLI = ['petto', 'schiena', 'spalle', 'bicipiti', 'tricipiti', 'addome', 'quadricipiti', 'femorali', 'glutei', 'adduttori', 'abduttori', 'polpacci'];
const UTENTI = {
  attivo: ATTIVO,
  // L'unico allenamento è il primo di HISTORY (giovedì 22): nella settimana resta il cerchio di giovedì, non quello di lunedì.
  // Chili, ripetizioni e serie della settimana restano quelli di `attivo`: nessuno scatto con questo utente li mostra
  'un-allenamento': {
    ...ATTIVO,
    history: HISTORY.slice(0, 1),
    weekly: { ...ATTIVO.weekly, workouts: 1 },
    weekDays: [false, false, false, true, false, false, false],
    streak: { ...ATTIVO.streak, this_week: { ...ATTIVO.streak.this_week, count: 1 } },
  },
  progressi: { ...ATTIVO, history: SALITA },
  suggerito: { ...ATTIVO, history: SUGGERITO_HISTORY },
  'carico-pensato': { ...ATTIVO, history: CARICO_HISTORY },
  storico: { ...ATTIVO, history: STORICO },
  nuovo: {
    history: [],
    plans: [],
    weekly: { workouts: 0, kg: 0, reps: 0 },
    weekDays: Array(7).fill(false),
    recovery: Object.fromEntries(MUSCLI.map((group) => [group, { status: 'PRONTO', percent: 100, last_trained: null }])),
    streak: { current_streak_weeks: 0, longest_streak_weeks: 0, this_week: { count: 0, goal: 3, completed: false } },
    profile: {
      success: true, level: 1, total_xp: 0, xp_into_level: 0, xp_for_next_level: 100,
      lifetime_volume_kg: 0, total_sessions: 0, longest_streak: 0, exercises: [],
      achievements: PROFILE_ATTIVO.achievements.map((a) => ({ ...a, unlocked_at: null, locked: true })),
    },
    groups: [],
  },
};

const fixtures = [
  ['user/read.php', user],
  ['user/check_availability.php', checkAvailability],
  ['admin/signup_codes.php', signupCodes],
  ['user/consent.php', () => ({ success: true, consents: { terms: { granted: true }, health_data: { granted: true } } })],
  ['workout_history/read.php', ({ u }) => ({ success: true, records: u.history })],
  ['workout/read_plans.php', ({ plans, u }) => ({ success: true, records: plans ? PLAN_SETS[plans] : u.plans })],
  ['workout_stats/dashboard.php', ({ u, gratis, sets }) => gratis ? ({
    // Piano Gratis: solo il totale delle serie e lo stato pronto / in recupero, senza percentuali né date
    success: true, detail: 'basic', weekly_workouts: u.weekly.workouts, week_days: u.weekDays, weekly_goal: 3,
    weekly_volume: { total_weight: u.weekly.kg, total_reps: u.weekly.reps }, weekly_sets: { total: 14 },
    recovery: Object.fromEntries(Object.entries(u.recovery).map(([group, r]) => [group, { status: r.status === 'PRONTO' ? 'PRONTO' : 'IN RECUPERO', last_trained: stamp(-3, '18:00:00') }])),
  }) : ({
    success: true, detail: 'full', weekly_workouts: u.weekly.workouts, week_days: u.weekDays, weekly_goal: 3,
    weekly_volume: { total_weight: u.weekly.kg, total_reps: u.weekly.reps }, recovery: u.recovery,
    // Le serie per muscolo le mandano solo i flussi della tab Volume (`sets`): le altre schermate restano com'erano
    ...(sets ? { weekly_sets: u.sets } : {}),
  })],
  ['gamification/streak.php', ({ u }) => ({ success: true, ...u.streak })],
  ['gamification/profile.php', ({ u }) => u.profile],
  ['exercise/read_all.php', ({ catalog }) => ({ success: true, records: catalog === 'completo' ? CATALOG_COMPLETO : CATALOG })],
  ['user_stats/read.php', ({ statsError }) => (statsError ? { __status: 500, success: false } : { success: true, records: BODY, consent_required: false, consent_updated: false })],
  ['groups/list.php', ({ u }) => ({ success: true, groups: u.groups })],
  ['groups/read.php', () => ({
    success: true,
    group: { id: 1, name: 'Palestra Esempio', type: 'gym', invite_code: 'ESEMPIO7', invite_enabled: true, members_count: 4, max_members: 30, my_role: 'owner', name_locked: false, name_locked_until: null },
    week: { iso: '2026-W43', from: isoDay(-2), to: isoDay(4) },
    members: [
      { username: 'atleta_demo', role: 'owner', is_me: true, ref: null },
      { username: 'atleta_2', role: 'member', is_me: false, ref: 'm-2' },
      { username: 'atleta_4', role: 'admin', is_me: false, ref: 'm-3' },
      { username: 'atleta_3', role: 'member', is_me: false, ref: 'm-4' },
    ],
    board_type: 'week',
    board: GROUP_ROWS,
  })],
  ['admin/reports.php', () => ({ success: true, reports: [
    { id: 1, group_id: 1, group_name: 'Palestra Esempio', target: 'post', target_label: 'Commento di atleta_2', reason: 'Linguaggio offensivo verso un altro membro', status: 'open', created_at: stamp(-1, '18:20:00') },
  ] })],
  ['admin/groups.php', () => ({ success: true, groups: [
    { id: 1, name: 'Palestra Esempio', owner: 'atleta_demo', members_count: 4, created_at: stamp(-300, '10:00:00'), name_locked: false, name_locked_until: null, group_admin_renames: 0 },
  ] })],
  ['admin/exercises.php', () => ({ success: true, exercises: CATALOG.map((e) => ({ ...e, equipment: null, uses: 42, similar: [], merged_into: null, created_by_username: 'atleta_demo' })), muscle_groups: ['petto', 'schiena', 'quadricipiti', 'femorali'], equipment: [] })],
];
const fallback = { success: true, records: [] };

const FREEZE_CSS = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}';
const SETTLE_MS = 2500;

const browser = await chromium.launch();
const problems = [];
const failures = [];
let shots = 0;

async function freeze(page) {
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => !document.querySelector('[role="progressbar"]:not([aria-valuenow])'), null, { timeout: 15000 })
    .catch(async (err) => {
      const busy = await page.$$eval('[role="progressbar"]:not([aria-valuenow])', (els) => els.map((e) => e.outerHTML.slice(0, 160)));
      throw new Error(`spinner ancora attivo (${busy.length}): ${busy.join(' | ')} :: ${err.message.split('\n')[0]}`);
    });
  await page.addStyleTag({ content: FREEZE_CSS });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(SETTLE_MS);
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.activeElement?.blur());
}

// `clip`: un locator da ritagliare al posto della pagina intera (i dialog)
async function snap(page, name, tag, clip) {
  await freeze(page);
  const text = await (clip ?? page.locator('body')).innerText();
  const suspicious = text.match(/pagina non trovata|impossibile caricare|errore nel caricamento|Errore/i);
  if (suspicious) problems.push(`[${tag}] ${name}: testo sospetto "${suspicious[0]}"`);
  const file = { path: path.join(outDir, `${name}_${tag}.png`), animations: 'disabled', caret: 'hide' };
  await (clip ? clip.screenshot(file) : page.screenshot({ ...file, fullPage: true }));
  shots++;
}

async function attempt(tag, name, fn) {
  try {
    await fn();
  } catch (err) {
    failures.push(`[${tag}] ${name}: ${err.message.split('\n')[0]}`);
  }
}

// SHOTS_WIDTHS="320,390" sostituisce le larghezze di base (altezza 844 per tutte tranne 1440, alta 900)
const viewports = (process.env.SHOTS_WIDTHS || '390,1440').split(',').map(Number).map((w) => ({ w, h: w >= 1440 ? 900 : 844 }));
const themes = ['light', 'dark'];

async function openPage(vp, theme, opts, tag) {
  const ctx = await browser.newContext({
    viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 1, reducedMotion: 'reduce',
    colorScheme: theme, locale: 'it-IT', timezoneId: 'Europe/Rome',
  });
  await ctx.clock.setFixedTime(NOW);
  await ctx.addInitScript(({ mode, loggedIn, reminder, today, draft }) => {
    localStorage.setItem('themeMode', mode);
    localStorage.setItem('lx_locale', 'it');
    localStorage.setItem('lx_lang_choice', 'it');
    localStorage.removeItem('gym_focus_workout_draft');
    // Allenamento in corso su questo browser (il ventaglio propone «Riprendi»)
    if (draft) localStorage.setItem('gym_focus_workout_draft', JSON.stringify({ selectedDay: { id: 10, name: 'Giorno 1' }, selectedDayId: 10, startTime: Date.now() - 600000 }));
    // Promemoria dell'email già mostrato oggi (orologio fisso 2026-10-23), salvo `reminder`: la finestra non copre la pagina
    if (!reminder) localStorage.setItem('lx_email_reminder_1', today);
    if (loggedIn) {
      localStorage.setItem('isLoggedIn', 'true');
      localStorage.setItem('user', JSON.stringify({ id: 1, username: 'atleta_demo' }));
    } else {
      localStorage.removeItem('isLoggedIn');
      localStorage.removeItem('user');
    }
  }, { mode: theme, loggedIn: opts.loggedIn, reminder: opts.reminder === true, today: TODAY, draft: opts.draft === true });
  await ctx.route('**/backend/**', (route) => {
    const url = route.request().url();
    const hit = fixtures.find(([key]) => url.includes(key));
    const body = hit ? hit[1]({ admin: opts.admin === true, gratis: opts.gratis === true, email: opts.email, tierState: opts.tierState, codice: opts.codice, modules: opts.modules, plates: opts.plates, url, plans: opts.plans, catalog: opts.catalog, sets: opts.sets === true, statsError: opts.statsError === true, u: UTENTI[opts.utente ?? 'attivo'] }) : fallback;
    const { __status: status = 200, ...payload } = body;
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(payload) });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (err) => problems.push(`[${tag}] ${page.url()} pageerror: ${err.message}`));
  page.on('console', (msg) => { if (msg.type() === 'error') problems.push(`[${tag}] ${page.url()} console: ${msg.text()}`); });
  return { ctx, page };
}

const SHOT_LIST = [
  ['landing', '/', { loggedIn: false }],
  ['home', '/', { loggedIn: true }],
  ['home-nuovo', '/', { loggedIn: true, utente: 'nuovo' }],
  ['progressi', '/progressi?tab=progress', { loggedIn: true }],
  ['progressi-nuovo', '/progressi?tab=progress', { loggedIn: true, utente: 'un-allenamento' }],
  ['misure', '/progressi?tab=body', { loggedIn: true }],
  // Lettura delle misure fallita (il server risponde 500): l'errore nella pagina con «Riprova»
  ['misure-errore', '/progressi?tab=body', { loggedIn: true, statsError: true, readyText: 'Errore nel caricamento delle statistiche' }],
  // Tab Volume: con il modulo Recupero attivo (card «Questa settimana» e «Per muscolo») e con il modulo spento (solo la card
  // della settimana)
  ['volume', '/progressi?tab=volume', { loggedIn: true, sets: true, readyText: 'Per muscolo' }],
  ['volume-base', '/progressi?tab=volume', { loggedIn: true, sets: true, modules: { recovery: false }, readyText: 'Questa settimana' }],
  // Pagina di un esercizio (la panca): 12 sessioni, grafico in salita, record e cronologia
  ['progressi-esercizio', '/progressi/esercizi/3', { loggedIn: true, utente: 'progressi', ready: 'Panca piana' }],
  // Account: l'elenco delle voci (con il livello in testata) e, una per una, le sue pagine
  ['account', '/account', { loggedIn: true }],
  ['account-profilo', '/account/profilo', { loggedIn: true }],
  ['account-moduli', '/account/moduli', { loggedIn: true }],
  ['account-dati', '/account/dati', { loggedIn: true }],
  ['account-sicurezza', '/account/sicurezza', { loggedIn: true }],
  ['livelli', '/livelli', { loggedIn: true }],
  ['gruppi', '/gruppi', { loggedIn: true }],
  ['gruppo-dettaglio', '/gruppi/1', { loggedIn: true }],
  ['allenamenti-piani', '/schede', { loggedIn: true }],
  ['allenamenti-piani-ricche', '/schede', { loggedIn: true, plans: 'ricche' }],
  // Pagina di una scheda in lettura: attiva (con «Inizia»), non attiva (con «Rendi attiva»), ricca (giorni lunghi e vuoto)
  ['allenamenti-piani-pagina', '/schede/5', { loggedIn: true, ready: 'Push Pull' }],
  ['allenamenti-piani-pagina-non-attiva', '/schede/6', { loggedIn: true, ready: 'Gambe e core' }],
  ['allenamenti-piani-pagina-ricche', '/schede/5', { loggedIn: true, plans: 'ricche', ready: 'Push Pull Legs' }],
  ['allenamenti-cronologia', '/storico', { loggedIn: true, utente: 'storico', readyText: 'Gambe' }],
  // Pagina di un allenamento con giorno della scheda, record e dettaglio
  ['storico-allenamento', '/storico/250', { loggedIn: true, utente: 'storico', ready: 'Push A' }],
  // Vista «Calendario»: ottobre 2026 con tre giorni allenati (15, 19 e 22), scelto il 22 col suo allenamento; senza ?giorno
  // si apre su oggi (23 ottobre), che non ha allenamenti
  ['storico-calendario', '/storico?vista=calendario&giorno=2026-10-22', { loggedIn: true, utente: 'storico', ready: 'Storico', readyText: 'Push A' }],
  ['storico-calendario-vuoto', '/storico?vista=calendario', { loggedIn: true, utente: 'storico', readyText: 'Nessun allenamento in questo giorno.' }],
  ['admin', '/admin', { loggedIn: true, admin: true }],
];

for (const vp of viewports) {
  for (const theme of themes) {
    const tag = `${vp.w}_${theme}`;

    for (const [name, url, opts] of SHOT_LIST) {
      if (!want(name)) continue;
      await attempt(tag, name, async () => {
        const { ctx, page } = await openPage(vp, theme, opts, tag);
        try {
          await page.goto(`${base}${url}`, { waitUntil: 'domcontentloaded' });
          if (opts.ready) await page.getByRole('heading', { level: 1, name: opts.ready }).waitFor();
          if (opts.readyText) await page.getByText(opts.readyText).first().waitFor();
          await snap(page, name, tag);
        } finally {
          await ctx.close();
        }
      });
    }

    // «nomi-lunghi»: il giorno dal nome più lungo è scelto come fa l'app, da «Inizia» nella pagina della scheda (il Focus si apre
    // con quel giorno già selezionato). Con un clic sull'etichetta nel Focus, invece, due giri della stessa build differiscono
    // di qualche pixel sugli angoli arrotondati: lo stato iniziale è deterministico, quello dopo un cambio di scelta no.
    // Il nome non deve cambiare riga né larghezza.
    if (want('focus-scelta-giorno-nomi-lunghi')) {
      await attempt(tag, 'focus-scelta-giorno-nomi-lunghi', async () => {
        const { ctx, page } = await openPage(vp, theme, { loggedIn: true, plans: 'nomi-lunghi' }, tag);
        try {
          await page.goto(`${base}/schede/5`, { waitUntil: 'domcontentloaded' });
          await page.getByRole('button', { name: `Inizia ${LONGEST_DAY}`, exact: true }).click();
          await page.getByRole('radio', { name: LONGEST_DAY, exact: true, checked: true }).waitFor();
          await snap(page, 'focus-scelta-giorno-nomi-lunghi', tag);
        } finally {
          await ctx.close();
        }
      });
    }

    for (const [name, plans] of [['focus-scelta-giorno-un-giorno', 'un-giorno'], ['focus-scelta-giorno-vuoto', 'un-giorno-vuoto']]) {
      if (!want(name)) continue;
      await attempt(tag, name, async () => {
        const { ctx, page } = await openPage(vp, theme, { loggedIn: true, plans }, tag);
        try {
          await page.goto(`${base}/focus`, { waitUntil: 'domcontentloaded' });
          await page.getByRole('button', { name: 'Inizia allenamento', exact: true }).waitFor();
          await snap(page, name, tag);
        } finally {
          await ctx.close();
        }
      });
    }

    // La pagina della scheda ricca in modifica: giorni con più di 4 esercizi, vuoto, nome lungo
    if (want(PLANS_OPEN_SHOT)) {
      await attempt(tag, PLANS_OPEN_SHOT, async () => {
        const { ctx, page } = await openPage(vp, theme, { loggedIn: true, plans: 'ricche' }, tag);
        try {
          await page.goto(`${base}/schede/5`, { waitUntil: 'domcontentloaded' });
          await page.getByRole('button', { name: 'Modifica', exact: true }).click();
          await page.getByText('Nessun esercizio aggiunto').first().waitFor();
          await snap(page, PLANS_OPEN_SHOT, tag);
        } finally {
          await ctx.close();
        }
      });
    }

    // La riga del peso suggerito (#235) nei tre casi (#148): «+2,5 kg rispetto all'ultima volta», «Stesso peso dell'ultima volta» (panca, bilanciere) e «Sali di uno scatto» (croci, macchina), più il peso scritto diverso dal suggerito. Le attese accettano anche il vecchio bottone («Sali a 57,5», «Resta a 62,5», «Peso suggerito: resta a 50»), per le schermate di riferimento da una build precedente: toglile, con il ramo `if` del peso cambiato, quando `main` contiene la riga nuova
    if (want(...Object.values(SUGGESTED_SHOTS))) await attempt(tag, 'focus-peso-suggerito', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true, plans: 'suggerito', utente: 'suggerito' }, tag);
      try {
        await page.goto(`${base}/focus`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Inizia allenamento', exact: true }).click();
        await page.getByRole('button', { name: 'Conferma serie', exact: true }).waitFor();
        await page.getByText(/Sali a 57|rispetto all.ultima volta|Per lato/).first().waitFor();
        await snap(page, SUGGESTED_SHOTS.sali, tag);
        // Il peso scritto è diverso dal suggerito: «Suggerito 57,5 kg · Usa · Perché?» (esercizi senza calcolatore) o «Per lato … · Usa 57,5 kg»
        // (bilanciere). Una build senza la riga (il bottone di prima) non ha questo stato: lo scatto si salta
        if (await page.getByRole('button', { name: /^(Perché\?|Per lato)/ }).count() > 0) {
          await page.getByLabel('Peso (kg)').fill('60');
          await page.getByText(/Suggerito|Usa 57,5/).first().waitFor();
          await snap(page, SUGGESTED_SHOTS.cambiato, tag);
        }
        const confirmSet = async (weight, reps) => {
          await page.getByLabel('Peso (kg)').fill(weight);
          await page.getByLabel('Ripetizioni').fill(reps);
          await page.getByRole('button', { name: 'Conferma serie', exact: true }).click();
          await page.getByRole('button', { name: 'Salta timer', exact: true }).click().catch(() => {});
          await page.getByRole('button', { name: 'Conferma serie', exact: true }).waitFor();
        };
        await confirmSet('57.5', '10');
        await confirmSet('62.5', '10');
        await page.getByText(/Resta a 62,5|Stesso peso dell.ultima volta/).first().waitFor();
        await snap(page, SUGGESTED_SHOTS.resta, tag);
        await confirmSet('62.5', '8');
        await page.getByRole('heading', { name: 'Croci' }).waitFor();
        await page.getByText(/Sali di uno scatto/).first().waitFor();
        await snap(page, SUGGESTED_SHOTS.scatto, tag);
        await confirmSet('30', '12');
        await confirmSet('30', '12');
        await confirmSet('30', '12');
        await page.getByRole('heading', { name: 'Rematore con bilanciere' }).waitFor();
        await page.getByRole('button', { name: /^Peso suggerito: resta a 50/ }).or(page.getByRole('button', { name: /^Perché\?/ })).or(page.getByRole('button', { name: /^Per lato/ })).first().click();
        await page.getByText('hai fatto meno serie di quelle in scheda').waitFor();
        await snap(page, SUGGESTED_SHOTS.menoSerie, tag, page.getByRole('dialog'));
      } finally {
        await ctx.close();
      }
    });

    if (want(...Object.values(PLATES_SHOTS))) await attempt(tag, 'focus-dischi', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true, plans: 'suggerito', utente: 'suggerito' }, tag);
      try {
        await page.goto(`${base}/focus`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Inizia allenamento', exact: true }).click();
        await page.getByRole('button', { name: 'Conferma serie', exact: true }).waitFor();
        const openPlates = async () => {
          await page.getByRole('button', { name: 'Altre azioni', exact: true }).click();
          await page.getByRole('menuitem', { name: 'Dischi', exact: true }).click();
          await page.getByRole('dialog', { name: 'Dischi' }).waitFor();
        };
        const dialog = page.getByRole('dialog', { name: 'Dischi' });
        await page.getByLabel('Peso (kg)').fill('100');
        await openPlates();
        await snap(page, PLATES_SHOTS.cento, tag, dialog);
        await dialog.getByRole('button', { name: 'Chiudi', exact: true }).click();
        await dialog.waitFor({ state: 'detached' });
        await page.getByLabel('Peso (kg)').fill('101');
        await openPlates();
        await snap(page, PLATES_SHOTS.centouno, tag, dialog);
        await dialog.getByRole('button', { name: 'Bilancieri e dischi', exact: true }).click();
        const editor = page.getByRole('dialog', { name: 'Bilancieri e dischi' });
        await editor.waitFor();
        await snap(page, PLATES_SHOTS.editor, tag, editor);
      } finally {
        await ctx.close();
      }
    });

    // La riga dei dischi (#149): stessa scheda e stesso utente del peso suggerito. La panca parte da 57,5 kg (suggerito, «↑ +2,5 kg»)
    if (want(...Object.values(PLATES_LINE_SHOTS))) await attempt(tag, 'focus-dischi-riga', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true, plans: 'suggerito', utente: 'suggerito' }, tag);
      try {
        await page.goto(`${base}/focus`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Inizia allenamento', exact: true }).click();
        await page.getByRole('button', { name: 'Conferma serie', exact: true }).waitFor();
        const line = page.getByTestId('plates-line');
        await line.waitFor();
        await snap(page, PLATES_LINE_SHOTS.suggerito, tag);
        // 187,5 kg sono quattro gruppi di dischi per lato (4×20 · 2,5 · 1,25): a 320 px il testo dei dischi e «Usa 57,5 kg» vanno a capo
        await page.getByLabel('Peso (kg)').fill('187.5');
        await page.getByRole('button', { name: /^Usa 57,5/ }).waitFor();
        await snap(page, PLATES_LINE_SHOTS.usa, tag);
        await page.getByLabel('Peso (kg)').fill('101');
        await line.getByText(/manca 1/).waitFor();
        await snap(page, PLATES_LINE_SHOTS.manca, tag);
        await page.getByLabel('Peso (kg)').fill('57.5');
        await line.getByRole('button', { name: /^Per lato/ }).first().click();
        const dialog = page.getByRole('dialog', { name: 'Dischi' });
        await dialog.getByText(/^Perché/).first().waitFor();
        await snap(page, PLATES_LINE_SHOTS.perche, tag, dialog);
        await dialog.getByRole('button', { name: 'Chiudi', exact: true }).click();
        await dialog.waitFor({ state: 'detached' });
        // Il recupero: la prima serie a 67,5 kg, la seconda parte da 62,5 kg (il suggerito): si toglie un disco da 2,5
        await page.getByLabel('Peso (kg)').fill('67.5');
        await page.getByLabel('Ripetizioni').fill('10');
        await page.getByRole('button', { name: 'Conferma serie', exact: true }).click();
        await page.getByTestId('rest-plates').waitFor();
        await snap(page, PLATES_LINE_SHOTS.recupero, tag);
      } finally {
        await ctx.close();
      }
    });

    // Il carico pensato (#149): la finestra «Dischi» aperta dalla riga sotto i campi sulla prima serie, a 100 kg (20 · 15 · 5) con la riga che spiega
    if (want(PLATES_PLANNED_SHOT)) await attempt(tag, 'focus-dischi-carico-pensato', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true, plans: 'carico-pensato', utente: 'carico-pensato' }, tag);
      try {
        await page.goto(`${base}/focus`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Inizia allenamento', exact: true }).click();
        await page.getByRole('button', { name: 'Conferma serie', exact: true }).waitFor();
        await page.getByTestId('plates-line').getByRole('button', { name: /^Per lato/ }).first().click();
        const dialog = page.getByRole('dialog', { name: 'Dischi' });
        await dialog.getByText("Dischi scelti per cambiarne meno tra una serie e l'altra.").waitFor();
        await snap(page, PLATES_PLANNED_SHOT, tag, dialog);
      } finally {
        await ctx.close();
      }
    });

    // La tabella delle percentuali in Focus: la voce «Percentuali» del menu «⋯» sulla panca (bilanciere), dal miglior 1RM delle ultime sessioni
    if (want(PERCENT_SHOTS.focus)) await attempt(tag, 'focus-percentuali', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true, plans: 'suggerito', utente: 'suggerito' }, tag);
      try {
        await page.goto(`${base}/focus`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Inizia allenamento', exact: true }).click();
        await page.getByRole('button', { name: 'Conferma serie', exact: true }).waitFor();
        await page.getByRole('button', { name: 'Altre azioni', exact: true }).click();
        await page.getByRole('menuitem', { name: 'Percentuali', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Percentuali' });
        await dialog.getByRole('table').waitFor();
        await snap(page, PERCENT_SHOTS.focus, tag, dialog);
      } finally {
        await ctx.close();
      }
    });

    // La stessa tabella nella pagina di un esercizio in Progressi (la panca): il bottone «Percentuali» sotto i riquadri.
    // Il catalogo con gli attrezzi (come il server vero): la panca è a bilanciere, il passo è 2,5 kg
    if (want(PERCENT_SHOTS.progressi)) await attempt(tag, 'progressi-percentuali', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true, utente: 'progressi', ready: 'Panca piana', catalog: 'completo' }, tag);
      try {
        await page.goto(`${base}/progressi/esercizi/3`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Percentuali', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Percentuali' });
        await dialog.getByRole('table').waitFor();
        await snap(page, PERCENT_SHOTS.progressi, tag, dialog);
      } finally {
        await ctx.close();
      }
    });

    if (want(...Object.values(FOCUS_SHOTS))) await attempt(tag, 'focus', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true }, tag);
      try {
        await page.goto(`${base}/focus`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Inizia allenamento', exact: true }).waitFor();
        await snap(page, FOCUS_SHOTS.scelta, tag);

        // Il giorno si sceglie da un gruppo di opzioni (role="radio")
        await page.getByRole('radio', { name: 'Trazione', exact: true }).click();
        await page.getByRole('button', { name: 'Inizia allenamento', exact: true }).click();
        await page.getByRole('button', { name: 'Conferma serie', exact: true }).waitFor();

        // Trazioni: 12 / 10 / a cedimento (min. 6) con Rest Pause. Il recupero si fotografa dopo la prima serie;
        // la terza mostra l'obiettivo "a cedimento" in grigio e la tecnica già scelta
        const confirmSet = async (reps) => {
          await page.getByLabel('Peso (kg)').fill('60');
          await page.getByLabel('Ripetizioni').fill(reps);
          await page.getByRole('button', { name: 'Conferma serie', exact: true }).click();
        };
        const skipRest = async () => {
          await page.getByText('Recupero', { exact: true }).waitFor();
          await page.getByRole('button', { name: 'Salta timer', exact: true }).click();
          await page.getByRole('button', { name: 'Conferma serie', exact: true }).waitFor();
        };
        await confirmSet('12');
        await page.getByText('Recupero', { exact: true }).waitFor();
        await snap(page, FOCUS_SHOTS.recupero, tag);
        await skipRest();
        await confirmSet('10');
        await skipRest();
        await snap(page, FOCUS_SHOTS.allenamento, tag);

        // L'ultima serie dell'esercizio porta subito al successivo (Rematore, parte dal riscaldamento), senza recupero
        await confirmSet('8');
        await page.getByRole('heading', { name: 'Rematore con bilanciere' }).waitFor();
        await snap(page, FOCUS_SHOTS.riscaldamento, tag);
        // «Salta esercizio» sta nel menu «Altre azioni» della barra: si apre, si sceglie la voce e si aspetta che il menu sparisca
        for (let i = 0; i < 10 && !(await page.getByText('Riepilogo', { exact: true }).isVisible()); i++) {
          await page.getByRole('button', { name: 'Altre azioni', exact: true }).click();
          await page.getByRole('menuitem', { name: 'Salta esercizio', exact: true }).click();
          await page.getByRole('menu').waitFor({ state: 'detached' });
        }
        await page.getByText('Riepilogo', { exact: true }).waitFor();
        await snap(page, FOCUS_SHOTS.riepilogo, tag);
      } finally {
        await ctx.close();
      }
    });

    // Serie fatte sotto i pallini (#223): si confermano le serie dal Focus, come fa l'app
    for (const [key, { shot, plans }] of Object.entries(DONE_SETS_SHOTS)) {
      if (!want(shot)) continue;
      await attempt(tag, shot, async () => {
        const { ctx, page } = await openPage(vp, theme, { loggedIn: true, plans }, tag);
        try {
          await page.goto(`${base}/focus`, { waitUntil: 'domcontentloaded' });
          await page.getByRole('button', { name: 'Inizia allenamento', exact: true }).click();
          await page.getByRole('button', { name: 'Conferma serie', exact: true }).waitFor();
          const confirmSet = async (weight, reps) => {
            await page.getByLabel('Peso (kg)').fill(weight);
            await page.getByLabel('Ripetizioni').fill(reps);
            await page.getByRole('button', { name: 'Conferma serie', exact: true }).click();
            await page.getByText('Recupero', { exact: true }).waitFor();
            await page.getByRole('button', { name: 'Salta timer', exact: true }).click();
            await page.getByRole('button', { name: 'Conferma serie', exact: true }).waitFor();
          };
          if (key === 'poche' || key === 'correggi') {
            await confirmSet('32.5', '10');
            await confirmSet('35', '8');
            await confirmSet('35', '7');
            await page.getByRole('button', { name: 'Altre azioni', exact: true }).click();
            await page.getByRole('menuitem', { name: 'Salta serie', exact: true }).click();
            await page.getByRole('menu').waitFor({ state: 'detached' });
          } else {
            for (const [weight, reps] of [['20', '10'], ['40', '8'], ['60', '10'], ['70', '8'], ['80', '6'], ['90', '6'], ['100', '5'], ['100', '5'], ['102.5', '10']]) {
              await confirmSet(weight, reps);
            }
          }
          if (key === 'correggi') {
            await page.getByRole('button', { name: /^Serie fatte: / }).click();
            const dialog = page.getByRole('dialog');
            await dialog.waitFor();
            await dialog.getByRole('button', { name: /^Serie 1/ }).click();
            await dialog.getByRole('group', { name: /^Correggi / }).waitFor();
          }
          await snap(page, shot, tag, key === 'correggi' ? page.getByRole('dialog') : undefined);
        } finally {
          await ctx.close();
        }
      });
    }

    if (want(...Object.values(PLAN_EDITOR_SHOTS))) await attempt(tag, 'piani-editor', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true }, tag);
      try {
        await page.goto(`${base}/schede/5`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Modifica', exact: true }).click();
        await page.getByText('Trazioni').first().waitFor();
        await snap(page, PLAN_EDITOR_SHOTS.giorni, tag);

        // I dialog sono più alti dello schermo: si allarga la finestra e si ritaglia il solo dialog
        await page.setViewportSize({ width: vp.w, height: 1600 });
        const snapDialog = (name) => snap(page, name, tag, page.getByRole('dialog'));

        await page.getByRole('button', { name: 'Aggiungi esercizio' }).first().click();
        await page.locator('#mui-component-select-muscleGroup').click();
        await page.getByRole('option', { name: 'Petto' }).click();
        await page.getByLabel('Nome esercizio').fill('Croci');
        await page.getByRole('option', { name: 'Croci' }).click();
        await page.getByLabel('Serie', { exact: true }).fill('3');
        await page.getByLabel('Riscaldamento', { exact: true }).fill('2');
        await page.getByLabel('Ripetizioni').fill('8-10');
        await page.getByRole('combobox', { name: /Tecnica/ }).click();
        await page.getByRole('option', { name: 'Drop set (stripping)' }).click();
        await page.getByLabel('Recupero (s)').fill('90');
        await snapDialog(PLAN_EDITOR_SHOTS.aggiungiCompatto);

        await page.getByLabel('Serie diverse').check();
        await page.getByRole('group', { name: 'Serie 1' }).getByRole('textbox').fill('12');
        await page.getByRole('group', { name: 'Serie 2' }).getByRole('textbox').fill('10');
        const last = page.getByRole('group', { name: 'Serie 3' });
        await last.getByRole('checkbox', { name: 'A cedimento' }).check();
        await last.getByRole('textbox').fill('6');
        await snapDialog(PLAN_EDITOR_SHOTS.aggiungiLista);
        await page.getByRole('button', { name: 'Annulla' }).click();
        await page.getByRole('dialog').waitFor({ state: 'detached' });

        // Trazioni ha serie diverse: la modifica si apre già per serie
        await page.getByRole('button', { name: 'Modifica esercizio' }).nth(2).click();
        await page.getByRole('group', { name: 'Serie 3' }).waitFor();
        await snapDialog(PLAN_EDITOR_SHOTS.modificaLista);
      } finally {
        await ctx.close();
      }
    });

    // Piano Gratis: schermate con i limiti, le righe con lucchetto e la sola lettura (account `gratis`)
    for (const [name, url] of [['home-gratis', '/'], ['volume-gratis', '/progressi?tab=volume']]) {
      if (!want(name)) continue;
      await attempt(tag, name, async () => {
        const { ctx, page } = await openPage(vp, theme, { loggedIn: true, gratis: true }, tag);
        try {
          await page.goto(`${base}${url}`, { waitUntil: 'domcontentloaded' });
          await snap(page, name, tag);
        } finally {
          await ctx.close();
        }
      });
    }
    // «troppe schede» e il tetto si vedono sull'elenco; «troppi giorni» nella pagina della scheda, in modifica
    for (const [name, plans, url, edit] of [
      ['allenamenti-piani-sola-lettura-schede', 'gratis-schede', '/schede', false],
      ['allenamenti-piani-sola-lettura-giorni', 'gratis-giorni', '/schede/1', true],
      ['allenamenti-piani-limite', 'gratis-limite', '/schede', false],
    ]) {
      if (!want(name)) continue;
      await attempt(tag, name, async () => {
        const { ctx, page } = await openPage(vp, theme, { loggedIn: true, gratis: true, plans }, tag);
        try {
          await page.goto(`${base}${url}`, { waitUntil: 'domcontentloaded' });
          if (edit) await page.getByRole('button', { name: 'Modifica', exact: true }).click();
          else await page.getByRole('button', { name: 'Nuova scheda' }).waitFor();
          await snap(page, name, tag);
        } finally {
          await ctx.close();
        }
      });
    }
    // «Tutti gli esercizi»: la pagina piena, poi con un testo cercato
    if (want('allenamenti-esercizi', 'allenamenti-esercizi-cerca')) await attempt(tag, 'allenamenti-esercizi', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true, catalog: 'completo' }, tag);
      try {
        await page.goto(`${base}/schede/esercizi`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('list').waitFor();
        await snap(page, 'allenamenti-esercizi', tag);
        await page.getByRole('textbox', { name: 'Cerca un esercizio' }).fill('squat');
        await page.getByText('Squat bulgaro').waitFor();
        await snap(page, 'allenamenti-esercizi-cerca', tag);
      } finally {
        await ctx.close();
      }
    });
    if (want('allenamenti-piani-nuova-gratis')) await attempt(tag, 'allenamenti-piani-nuova-gratis', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true, gratis: true, plans: 'gratis-nuova' }, tag);
      try {
        await page.goto(`${base}/schede`, { waitUntil: 'domcontentloaded' });
        await page.setViewportSize({ width: vp.w, height: 1600 });
        await page.getByRole('button', { name: 'Nuova scheda' }).click();
        await page.getByRole('dialog').waitFor();
        await snap(page, 'allenamenti-piani-nuova-gratis', tag, page.getByRole('dialog'));
      } finally {
        await ctx.close();
      }
    });
    if (want('storico-allenamento-elimina')) await attempt(tag, 'storico-allenamento-elimina', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true, utente: 'storico' }, tag);
      try {
        await page.goto(`${base}/storico/250`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('heading', { level: 1, name: 'Push A' }).waitFor();
        await page.getByRole('button', { name: 'Elimina', exact: true }).click();
        await page.getByRole('dialog').waitFor();
        await snap(page, 'storico-allenamento-elimina', tag, page.getByRole('dialog'));
      } finally {
        await ctx.close();
      }
    });
    // La pagina di un allenamento con il modulo di correzione aperto sulla prima serie della panca (nessun salvataggio: la fixture
    // di update_set.php non serve)
    if (want('storico-correggi-serie')) await attempt(tag, 'storico-correggi-serie', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true, utente: 'storico' }, tag);
      try {
        await page.goto(`${base}/storico/250`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('heading', { level: 1, name: 'Push A' }).waitFor();
        await page.getByRole('button', { name: /^Correggi Panca piana, Serie 1:/ }).click();
        await page.getByRole('group', { name: 'Correggi Panca piana, Serie 1' }).waitFor();
        await snap(page, 'storico-correggi-serie', tag);
      } finally {
        await ctx.close();
      }
    });
    // «Profilo e preferenze» con la finestra di una riga aperta: l'obiettivo settimanale, l'unità di misura, l'email, la data di nascita, il tema
    // e «Bilancieri e dischi» (predefiniti, e con dischi e bilancieri personalizzati; finestra alta, per vederla intera anche a 320 px)
    for (const [name, row, opts = {}] of [['account-profilo-obiettivo', 'Obiettivo settimanale'], ['account-profilo-unita', 'Unità di misura'], ['account-profilo-email', 'Email'], ['account-profilo-nascita', 'Data di nascita'], ['account-profilo-tema', 'Tema'], ['account-profilo-bilancieri', 'Bilancieri e dischi', { tall: true }], ['account-profilo-bilancieri-personalizzati', 'Bilancieri e dischi', { tall: true, plates: 'personalizzati' }]]) {
      if (!want(name)) continue;
      await attempt(tag, name, async () => {
        const { ctx, page } = await openPage(vp, theme, { loggedIn: true, plates: opts.plates }, tag);
        try {
          await page.goto(`${base}/account/profilo`, { waitUntil: 'domcontentloaded' });
          if (opts.tall) await page.setViewportSize({ width: vp.w, height: 2400 });
          await page.getByRole('button', { name: row, exact: true }).click();
          const dialog = page.getByRole('dialog');
          await dialog.waitFor();
          await snap(page, name, tag, dialog);
        } finally {
          await ctx.close();
        }
      });
    }
    if (want('allenamenti-piani-elimina-giorno')) await attempt(tag, 'allenamenti-piani-elimina-giorno', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true, gratis: true, plans: 'gratis-elimina' }, tag);
      try {
        await page.goto(`${base}/schede/1`, { waitUntil: 'domcontentloaded' });
        await page.setViewportSize({ width: vp.w, height: 1600 });
        await page.getByRole('button', { name: 'Modifica', exact: true }).click();
        await page.getByRole('button', { name: /^Elimina giorno/ }).first().click();
        await page.getByRole('dialog').waitFor();
        await snap(page, 'allenamenti-piani-elimina-giorno', tag, page.getByRole('dialog'));
      } finally {
        await ctx.close();
      }
    });
    if (want('focus-plus-dialogo', 'focus-plus-allenamento')) await attempt(tag, 'focus-plus-dialogo', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true, gratis: true }, tag);
      try {
        await page.goto(`${base}/focus`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Inizia allenamento', exact: true }).waitFor();
        await page.getByRole('radio', { name: 'Trazione', exact: true }).click();
        await page.getByRole('button', { name: 'Inizia allenamento', exact: true }).click();
        await page.getByRole('button', { name: 'Conferma serie', exact: true }).waitFor();
        await snap(page, 'focus-plus-allenamento', tag);
        // «Cambia esercizio» è una voce del menu «Altre azioni»; senza Plus il suo nome finisce con «(Plus)» e la finestra
        // si apre a menu chiuso
        await page.getByRole('button', { name: 'Altre azioni', exact: true }).click();
        await page.getByRole('menuitem', { name: /Cambia esercizio/ }).click();
        await page.getByRole('dialog').waitFor();
        await snap(page, 'focus-plus-dialogo', tag, page.getByRole('dialog'));
      } finally {
        await ctx.close();
      }
    });

    // Conferma email: finestra del codice, striscia, schermata di blocco, riga «Email» dell'account nei tre stati, cambio indirizzo
    for (const [name, url, opts] of [
      ['email-striscia', '/', { loggedIn: true, email: 'da-confermare' }],
      ['email-blocco', '/', { loggedIn: true, email: 'bloccato' }],
      ['email-account-da-confermare', '/account/profilo', { loggedIn: true, email: 'da-confermare' }],
      ['email-account-confermata', '/account/profilo', { loggedIn: true, email: 'confermata' }],
      ['email-account-cambio-in-attesa', '/account/profilo', { loggedIn: true, email: 'cambio-in-attesa' }],
    ]) {
      if (!want(name)) continue;
      await attempt(tag, name, async () => {
        const { ctx, page } = await openPage(vp, theme, opts, tag);
        try {
          await page.goto(`${base}${url}`, { waitUntil: 'domcontentloaded' });
          await page.getByRole('heading', { level: 1 }).first().waitFor();
          await snap(page, name, tag);
        } finally {
          await ctx.close();
        }
      });
    }
    if (want('email-dialogo-conferma')) await attempt(tag, 'email-dialogo-conferma', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true, email: 'da-confermare', reminder: true }, tag);
      try {
        await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
        const dialog = page.getByRole('dialog');
        await dialog.waitFor();
        await snap(page, 'email-dialogo-conferma', tag, dialog);
      } finally {
        await ctx.close();
      }
    });
    if (want('email-dialogo-cambia-indirizzo')) await attempt(tag, 'email-dialogo-cambia-indirizzo', async () => {
      const { ctx, page } = await openPage(vp, theme, { loggedIn: true, email: 'da-confermare' }, tag);
      try {
        await page.goto(`${base}/account/profilo`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Email', exact: true }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Cambia indirizzo' }).click();
        const dialog = page.getByRole('dialog', { name: 'Cambia indirizzo email' });
        await dialog.waitFor();
        await snap(page, 'email-dialogo-cambia-indirizzo', tag, dialog);
      } finally {
        await ctx.close();
      }
    });

    // Codici di registrazione: registrazione con il campo aperto (e il codice controllato o rifiutato), livello in Account, sezione admin
    for (const [name, url, opts] of [
      ['codici-registrazione-campo', '/register?code=PRIMAVERA-26', { loggedIn: false }],
      ['codici-account-gratis', '/account', { loggedIn: true, tierState: 'gratis' }],
      ['codici-account-plus', '/account', { loggedIn: true, tierState: 'plus' }],
      ['codici-account-attesa', '/account', { loggedIn: true, tierState: 'attesa', email: 'da-confermare' }],
      ['codici-account-non-applicato', '/account', { loggedIn: true, tierState: 'missed' }],
    ]) {
      if (!want(name)) continue;
      await attempt(tag, name, async () => {
        const { ctx, page } = await openPage(vp, theme, opts, tag);
        try {
          await page.goto(`${base}${url}`, { waitUntil: 'domcontentloaded' });
          await page.getByRole('heading', { level: 1 }).first().waitFor();
          await snap(page, name, tag);
        } finally {
          await ctx.close();
        }
      });
    }
    for (const [name, codice] of [['codici-registrazione-errore', 'errore'], ['codici-registrazione-ok', 'ok']]) {
      if (!want(name)) continue;
      await attempt(tag, name, async () => {
        const { ctx, page } = await openPage(vp, theme, { loggedIn: false, codice }, tag);
        try {
          await page.goto(`${base}/register?code=PRIMAVERA-26`, { waitUntil: 'domcontentloaded' });
          await page.getByLabel(/^Username/).fill('atletanuovo');
          await page.getByLabel(/^Email/).fill('nuovo@example.com');
          await page.getByLabel(/^Password/).fill('Segreta!2026');
          await page.getByLabel(/^Conferma password/).fill('Segreta!2026');
          await page.getByRole('button', { name: 'Avanti' }).click();
          if (codice === 'ok') await page.getByText('Il tuo profilo').waitFor();
          else await page.getByText('Il codice di registrazione non è valido.').waitFor();
          await snap(page, name, tag);
        } finally {
          await ctx.close();
        }
      });
    }
    const codesCard = (page) => page.getByRole('heading', { name: 'Codici di registrazione' }).locator('xpath=ancestor::*[contains(@class,"MuiCard-root")][1]');
    for (const name of ['codici-admin-elenco', 'codici-admin-creazione', 'codici-admin-dettaglio']) {
      if (!want(name)) continue;
      await attempt(tag, name, async () => {
        const { ctx, page } = await openPage(vp, theme, { loggedIn: true, admin: true }, tag);
        try {
          await page.goto(`${base}/admin`, { waitUntil: 'domcontentloaded' });
          const card = codesCard(page);
          await card.waitFor();
          if (name === 'codici-admin-creazione') await page.getByRole('button', { name: 'Nuovo codice' }).click();
          if (name === 'codici-admin-dettaglio') await page.getByRole('button', { name: 'Apri il codice AMICI-90' }).click();
          await page.getByRole('heading', { name: 'Codici di registrazione' }).scrollIntoViewIfNeeded();
          await snap(page, name, tag, codesCard(page));
        } finally {
          await ctx.close();
        }
      });
    }

    // Barra nuova: ventaglio del bottone centrale (telefono) e menu «Inizia allenamento ▾» (desktop)
    const FANS = [
      ['barra-ventaglio-2', { loggedIn: true, modules: { body: false } }],
      ['barra-ventaglio-3', { loggedIn: true }],
      ['barra-ventaglio-riprendi', { loggedIn: true, draft: true }],
    ];
    for (const [name, opts] of FANS) {
      if (!want(name) || vp.w >= 900) continue;
      await attempt(tag, name, async () => {
        const { ctx, page } = await openPage(vp, theme, opts, tag);
        try {
          await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
          await page.getByRole('button', { name: 'Cosa vuoi fare' }).click();
          await page.getByRole('dialog', { name: 'Cosa vuoi fare' }).waitFor();
          await snap(page, name, tag);
        } finally {
          await ctx.close();
        }
      });
    }

    if (want('barra-desktop-menu') && vp.w >= 1440) {
      await attempt(tag, 'barra-desktop-menu', async () => {
        const { ctx, page } = await openPage(vp, theme, { loggedIn: true }, tag);
        try {
          await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
          await page.getByRole('button', { name: 'Altre azioni' }).click();
          await page.getByRole('menu').waitFor();
          await snap(page, 'barra-desktop-menu', tag);
        } finally {
          await ctx.close();
        }
      });
    }

    console.log(`ok ${tag}`);
  }
}

await browser.close();

console.log(`\nScreenshot salvati: ${shots} in ${outDir}`);
if (failures.length) {
  console.log(`\nPagine NON riuscite (${failures.length}):`);
  failures.forEach((f) => console.log(`  ${f}`));
}
if (problems.length) {
  console.log(`\nAvvisi (errori console, testo sospetto) (${problems.length}):`);
  problems.forEach((p) => console.log(`  ${p}`));
}
process.exitCode = failures.length ? 1 : 0;
