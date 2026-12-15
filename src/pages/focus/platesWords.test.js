import { describe, it, expect, beforeAll } from 'vitest';
import { platesFor, plannedPlates, typedWeightShown } from './platesWords';

// Pesi previsti in kg per le serie allenanti, come li dà getSuggestions (una voce per serie, null dove manca il numero)
const KG_100_90_90 = [100, 90, 90];

describe('plannedPlates: il piano dei dischi di un esercizio', () => {
  it('pesi previsti in kg → pesi nell\'unità mostrata e un carico per serie', () => {
    expect(plannedPlates(null, 'kg', 'olympic', KG_100_90_90)).toEqual({
      weights: [100, 90, 90],
      loads: [[20, 15, 5], [20, 15], [20, 15]],
    });
  });

  it('senza pesi previsti (lista vuota o tutti null) non c\'è piano', () => {
    expect(plannedPlates(null, 'kg', 'olympic', [])).toBeNull();
    expect(plannedPlates(null, 'kg', 'olympic', [null, null])).toBeNull();
  });

  it('usa il bilanciere e i dischi attivi dell\'account', () => {
    // Bilanciere EZ da 10: 100 kg sono 45 per lato
    const plan = plannedPlates(null, 'kg', 'ez', [100, 90]);
    expect(plan.loads[0].reduce((a, b) => a + b, 0)).toBe(45);
    // Senza i 20: solo 15 e meno
    const noTwenty = plannedPlates({ kg: { plates: [15, 10, 5, 2.5, 1.25] } }, 'kg', 'olympic', [100, 90]);
    expect(noTwenty.loads.flat()).not.toContain(20);
  });

  it('in libbre porta i kg alla libbra mostrata con lo stesso passaggio del peso del campo', () => {
    // 102,06 kg e 92,99 kg sono 225 e 205 lb; il campo con «225» vale lo stesso
    const plan = plannedPlates(null, 'lb', 'olympic', [102.06, 92.99, 92.99]);
    expect(plan.weights).toEqual([225, 205, 205]);
    expect(plan.weights[0]).toBe(typedWeightShown('225', 'lb'));
    expect(plan.loads).toEqual([[45, 35, 10], [45, 35], [45, 35]]);
  });

  it('un peso previsto zero vale come nessun peso', () => {
    expect(plannedPlates(null, 'kg', 'olympic', [100, 0, 90]).loads).toEqual([[20, 15, 5], null, [20, 15]]);
  });
});

describe('platesFor: il carico mostrato', () => {
  let plan;
  beforeAll(() => { plan = plannedPlates(null, 'kg', 'olympic', KG_100_90_90); });

  it('senza piano: i dischi più grandi, come prima', () => {
    const { bar, result, byPlan } = platesFor(null, 'kg', 'olympic', 100);
    expect(bar.weight).toBe(20);
    expect(result).toEqual({ status: 'plates', plates: [20, 20], missing: 0 });
    expect(byPlan).toBe(false);
  });

  it('il peso è quello previsto della posizione: il carico del piano', () => {
    const { result, byPlan } = platesFor(null, 'kg', 'olympic', 100, { plan, planIndex: 0 });
    expect(result).toEqual({ status: 'plates', plates: [20, 15, 5], missing: 0 });
    expect(byPlan).toBe(true);
  });

  it('il carico del piano è uguale ai dischi più grandi: byPlan è falso', () => {
    const { result, byPlan } = platesFor(null, 'kg', 'olympic', 90, { plan, planIndex: 1 });
    expect(result.plates).toEqual([20, 15]);
    expect(byPlan).toBe(false);
  });

  it('il peso è diverso dal previsto: i dischi più grandi', () => {
    const { result, byPlan } = platesFor(null, 'kg', 'olympic', 100, { plan, planIndex: 1 });
    expect(result.plates).toEqual([20, 20]);
    expect(byPlan).toBe(false);
  });

  it('riscaldamento (posizione -1): i dischi più grandi, anche se il peso è un previsto', () => {
    const { result, byPlan } = platesFor(null, 'kg', 'olympic', 100, { plan, planIndex: -1 });
    expect(result.plates).toEqual([20, 20]);
    expect(byPlan).toBe(false);
  });

  it('riscaldamento con il peso dell\'ultima serie allenante: i dischi più grandi, la posizione -1 non pesca dalla fine', () => {
    // Piano di 90, 100: l'ultima serie è 20 · 15 · 5, ma un riscaldamento a 100 kg resta 20 · 20
    const tail = plannedPlates(null, 'kg', 'olympic', [90, 100]);
    expect(tail.loads[1]).toEqual([20, 15, 5]);
    expect(platesFor(null, 'kg', 'olympic', 100, { plan: tail, planIndex: -1 }).result.plates).toEqual([20, 20]);
  });

  it('una posizione fuori dal piano: i dischi più grandi', () => {
    expect(platesFor(null, 'kg', 'olympic', 100, { plan, planIndex: 7 }).result.plates).toEqual([20, 20]);
  });

  it('in libbre il peso del campo «225» è il previsto di 102,06 kg', () => {
    const lbPlan = plannedPlates(null, 'lb', 'olympic', [102.06, 92.99, 92.99]);
    const { result, byPlan } = platesFor(null, 'lb', 'olympic', typedWeightShown('225', 'lb'), { plan: lbPlan, planIndex: 0 });
    expect(result.plates).toEqual([45, 35, 10]);
    expect(byPlan).toBe(true);
  });

  it('peso non componibile: status e missing restano quelli di platesPerSide', () => {
    const odd = plannedPlates(null, 'kg', 'olympic', [101, 91]);
    const { result, byPlan } = platesFor(null, 'kg', 'olympic', 101, { plan: odd, planIndex: 0 });
    expect(result).toEqual({ status: 'plates', plates: [20, 15, 5], missing: 1 });
    expect(byPlan).toBe(true);
  });

  it('senza peso: nessun risultato', () => {
    expect(platesFor(null, 'kg', 'olympic', null, { plan, planIndex: 0 })).toMatchObject({ result: null, byPlan: false });
  });

  it('peso sotto il bilanciere: come prima, anche con un piano', () => {
    expect(platesFor(null, 'kg', 'olympic', 15, { plan, planIndex: 0 }).result).toEqual({ status: 'below_bar', plates: [], missing: 0 });
  });
});
