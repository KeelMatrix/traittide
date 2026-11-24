import { describe, expect, it } from 'vitest';
import { Chronicle, MAX_CREATURE_TRACKS, TRACK_FACT_LIMIT, WORLD_FACT_LIMIT, narrateFact, qualifiesRedistribution, storyForCreature, storyForFamily } from '../analytics/Chronicle';
import { environmentAtTick } from '../engine/Environment';
import { Simulation } from '../engine/Simulation';
import { parseExperiment } from '../experiments/ExperimentRunner';
import { livingWorldConfig } from '../experiments/livingWorld';

function habitat() {
  const config = livingWorldConfig('meadow', 24);
  config.environment = 'seasonal';
  Object.assign(config.world, { width: 240, height: 240, obstacles: 2 });
  Object.assign(config.agents, { population: 8, hunterRatio: 0, cooperativeRatio: 0, randomRatio: 0, reproductionThreshold: 60, maxAge: 18, metabolism: .2 });
  Object.assign(config.simulation, { decisionInterval: 7, sampleInterval: 19, historyLimit: 5, maxPopulation: 48, fixedDeltaTime: .1 });
  return config;
}

describe('engine-owned creature stories', () => {
  it('records exact life transitions and the cause of death for a tracked creature', () => {
    const sim = new Simulation(habitat());
    sim.trackStories([1], [1]);
    sim.step(360);
    const view = sim.snapshot().chronicle!, counters = sim.counters, genetics = sim.geneticsState()!;
    expect(counters.births).toBeGreaterThan(0);
    expect(counters.deaths).toBeGreaterThan(0);
    expect(genetics.final.extinctLineages).toBeGreaterThan(0);
    expect(view.counts.birth).toBe(counters.births);
    expect(view.counts.death).toBe(counters.deaths);
    expect(view.counts.extinction).toBe(genetics.final.extinctLineages);
    expect(view.counts.phase).toBe(4);
    expect(view.counts['dry-spell']).toBe(4);
    const biography = storyForCreature(view, 1);
    expect(biography.find(f => f.kind === 'founder')).toMatchObject({ tick: 0, agentId: 1, lineageId: 1, parentId: null, generation: 0 });
    const death = biography.find(f => f.kind === 'death' && f.agentId === 1)!;
    expect(death).toMatchObject({ kind: 'death', agentId: 1, cause: 'old age' });
    expect(narrateFact(death)).toBe('Creature #1 died of old age.');
    for (const f of storyForFamily(view, 1)) {
      expect('lineageId' in f && f.lineageId).toBe(1);
      if (f.kind === 'birth') expect(f.parentId).not.toBeNull();
      if (f.kind === 'survival') expect(f.tick - f.startTick).toBe(120);
    }
    expect(sim.agents.some(a => a.id === 1)).toBe(false);
    expect(sim.result('same').chronicle).not.toHaveProperty('tracks');
    expect(Simulation.restore(sim.checkpoint()).snapshot().chronicle).toEqual(view);
  });
  it('keeps exact aggregate counts after pruning, including dead tracked subjects', () => {
    const sim = new Simulation(habitat());
    sim.trackStories([1], [1]);
    sim.agents[0].health = 0;
    sim.step();
    const firstDeath = storyForCreature(sim.snapshot().chronicle!, 1).find(f => f.kind === 'death')!;
    expect(firstDeath).toMatchObject({ cause: 'predation' });
    for (let i = 0; i < WORLD_FACT_LIMIT + 5; i++) sim.applyEnvironment({ regeneration: .5 + i % 2 });
    const v = sim.snapshot().chronicle!;
    expect(v.recent).toHaveLength(WORLD_FACT_LIMIT);
    expect(v.counts.intervention).toBe(WORLD_FACT_LIMIT + 5);
    expect(v.nextId - 1).toBe(Object.values(v.counts).reduce((a,b) => a+b, 0));
    expect(v.recent).not.toContainEqual(firstDeath);
    expect(storyForCreature(v,1)).toContainEqual(firstDeath);
    expect(Simulation.restore(sim.checkpoint()).snapshot().chronicle).toEqual(v);
    sim.trackStories([], []);
    expect(storyForCreature(sim.snapshot().chronicle!,1)).toEqual([]);
  });
  it('rejects invalid tracking atomically, restores pinned histories, and keeps scientific data independent', () => {
    const config = habitat(), observer = new Simulation(config), plain = new Simulation(config);
    observer.trackStories([1,2], [1]); observer.step(120); plain.step(120);
    const v = observer.snapshot().chronicle!;
    expect(() => observer.trackStories([1,1], [1])).toThrow();
    expect(() => observer.trackStories([], [9999])).toThrow();
    expect(() => observer.trackStories(Array.from({ length: MAX_CREATURE_TRACKS + 1 }, (_,i) => i + 1), [])).toThrow();
    expect(observer.snapshot().chronicle).toEqual(v);
    const restored = Simulation.restore(observer.checkpoint());
    for (const sim of [observer, restored, plain]) { sim.applyEnvironment({ metabolism: 0.5 }); sim.step(247); }
    expect(restored.checkpoint()).toEqual(observer.checkpoint());
    expect(plain.stateHash()).toBe(observer.stateHash());
    expect(plain.result('same')).toEqual(observer.result('same'));
    const res = observer.result();
    expect(parseExperiment(JSON.stringify(res)).result).toEqual(res);
  });
  it('qualified regional redistribution uses two complete censuses with meaningful growth in count and share', () => {
    expect(qualifiesRedistribution(4,20,7,20)).toBe(true);
    expect(qualifiesRedistribution(4,20,7,21)).toBe(false);
    const config = habitat(), sim = new Simulation(config);
    const book = new Chronicle(240, 240);
    const members = sim.agents.map(a => ({ ...a, x: 10, y: 10 }));
    const sample = (tick: number) => book.boundary(tick, members, environmentAtTick(config, tick), environmentAtTick(config, tick).lastRegion);
    sample(0);
    members[0].x = 200;
    sample(119);
    sample(120);
    expect(book.evidence().counts.redistribution).toBe(0);
    for (const a of members.slice(1,4)) a.x = 200;
    sample(240);
    const shift = book.evidence().recent.find(e => e.kind === 'redistribution')!;
    expect(shift).toMatchObject({ tick: 240, region: 'northeast', startTick: 120, before: 1, totalBefore: 8, after: 4, totalAfter: 8 });
    expect(narrateFact(shift)).toBe('The northeast held 1 of 8 living creatures at tick 120 and 4 of 8 at tick 240.');
  });
  it('samples first, hundredth and thousandth actual interactions without one record per meal', () => {
    const sim = new Simulation(habitat()), a = sim.agents[0];
    const book = new Chronicle(240, 240);
    book.origin(0,'founder',a);
    book.track(0,[a.id],[a.lineageId!],a.id, () => true);
    for (let n = 1; n < 40000; n++) book.interaction(n,'feeding',a);
    const v = book.view();
    expect(v.counts.feeding).toBe(41);
    expect(v.recent.flatMap(f => f.kind === 'feeding' ? [f.count] : []).slice(0,3)).toEqual([1,100,1000]);
    expect(v.tracks.every(t => t.facts.length === TRACK_FACT_LIMIT && t.pruned === 10)).toBe(true);
  });
  it('reports measured parent/offspring gene differences without inferring fitness', () => {
    const config = habitat();
    Object.assign(config.controllers.forager.parameters, { mutationRate: 1, mutationMagnitude: .3 });
    const sim = new Simulation(config);
    const known = new Map(sim.agents.map(a => [a.id, a.traits.genome!]));
    let births = 0;
    for (let tick = 1; tick <= 175; tick++) {
      sim.step();
      const children = sim.agents.filter(a => !known.has(a.id));
      if (!children.length) continue;
      const facts = sim.snapshot().chronicle!.recent;
      for (const a of children) {
        const f = facts.find(f => f.kind === 'birth' && f.agentId === a.id);
        const genome = a.traits.genome!, parent = known.get(a.parentId!)!;
        const different = genome.filter((gene,index) => gene !== parent[index]).length;
        expect(f).toMatchObject({ tick, kind: 'birth', agentId: a.id, changedGenes: different });
        expect(narrateFact(f!)).toContain(`${different} of eight parameters`);
        known.set(a.id, genome);
        births++;
      }
    }
    expect(births).toBeGreaterThan(0);
  });
  it('empty worlds continue through environment boundaries without inventing a creature or lineage', () => {
    const config = habitat(); config.agents.population = 0;
    const sim = new Simulation(config);
    const terrain = sim.world.terrain!;
    const cells = [...new Set(sim.world.food.map(f => Math.floor(f.y * terrain.rows / terrain.height) * terrain.cols + Math.floor(f.x * terrain.cols / terrain.width)))];
    sim.applyHabitat({ tool: 'remove-plant', cells });
    sim.step(365);
    expect(sim.world.food).toHaveLength(0);
    expect(sim.snapshot().chronicle!.counts).toMatchObject({ founder: 0, birth: 0, introduced: 0, survival: 0, redistribution: 0, phase: 4, 'dry-spell': 4, intervention: 1 });
    expect(Simulation.restore(sim.checkpoint()).checkpoint()).toEqual(sim.checkpoint());
  });
  it('distinguishes introductions from births during regional pressure and records the sanctuary intervention', () => {
    const sim = new Simulation(habitat()); sim.step(150);
    const beforeBirths = sim.counters.births;
    const t = sim.world.terrain!, a = sim.agents[0];
    const x = Math.floor(a.x * t.cols / t.width), y = Math.floor(a.y * t.rows / t.height);
    const cell = y * t.cols + x;
    sim.applyHabitat({ tool: 'sanctuary', cells: [cell] });
    const clear = t.cells.findIndex((kind,i) => kind !== 'water' && sim.world.clear({ x:(i % t.cols + .5) * t.width / t.cols,y:(Math.floor(i / t.cols)+.5)*t.height/t.rows }));
    sim.applyHabitat({ tool: 'introduce', cells: [clear], species: 'forager' });
    const newcomer = sim.agents.at(-1)!, facts = sim.snapshot().chronicle!.recent;
    expect(facts.find(f => f.kind === 'introduced' && f.agentId === newcomer.id)).toMatchObject({ parentId: null, lineageId: newcomer.id, generation: 0, tick: 150 });
    expect(facts.filter(f => f.kind === 'intervention').map(narrateFact)).toEqual(['The user applied the sanctuary tool to 1 cell.', 'The user applied the introduce tool to 1 cell.']);
    expect(sim.counters.births).toBe(beforeBirths);
    expect(sim.world.protectedFromHunting(a)).toBe(true);
    expect(Simulation.restore(sim.checkpoint()).snapshot().chronicle).toEqual(sim.snapshot().chronicle);
  });
  it('rejects fabricated archive identities, mismatched track facts, windows, boundaries and cumulative counters', () => {
    const sim = new Simulation(habitat()); sim.trackStories([1],[1]); sim.step(150);
    type State = NonNullable<ReturnType<Simulation['checkpoint']>['chronicle']>;
    const cases: ((s: State) => void)[] = [
      s => { s.census.tick++; }, s => { s.nextId++; }, s => { s.counts.founder++; },
      s => { s.scarcity!.families.push([999, 1]); }, s => { s.living[0].feedings = 99999; },
      s => { s.tracks[0].id = 2; }, s => { s.tracks[0].facts[0].id += 2; }, s => { s.recent.pop(); },
      s => { const f = s.recent.find(f => f.kind === 'dry-spell')!; f.region = f.region === 'northwest' ? 'southeast' : 'northwest'; },
    ];
    for (const corrupt of cases) {
      const cp = sim.checkpoint(); corrupt(cp.chronicle!);
      expect(() => Simulation.restore(cp)).toThrow(/chronicle/i);
    }
  });
  it('checks observed censuses before same-tick edits and refuses missing subscribed facts', () => {
    const sim = new Simulation(habitat()); sim.trackStories([1], [1]); sim.step(120);
    const t = sim.world.terrain!;
    const cell = t.cells.findIndex((_kind,i) => sim.world.clear({ x:(i % t.cols + .5)*t.width/t.cols, y:(Math.floor(i / t.cols) + .5)*t.height/t.rows }));
    sim.applyHabitat({ tool: 'introduce', cells: [cell], species: 'forager' });
    const good = sim.checkpoint();
    expect(Simulation.restore(good).checkpoint()).toEqual(good);
    const changedPosition = structuredClone(good);
    const counts = changedPosition.chronicle!.census.counts, from = counts.findIndex(n => n > 0);
    counts[from]--; counts[(from + 1) % counts.length]++;
    expect(() => Simulation.restore(changedPosition)).toThrow(/observed positions/);
    const changedFamily = structuredClone(good);
    changedFamily.chronicle!.scarcity!.families[0][1]++;
    expect(() => Simulation.restore(changedFamily)).toThrow(/observed members/);
    const omitted = structuredClone(good);
    const track = omitted.chronicle!.tracks.find(t => t.facts.some(f => f.tick > 0))!;
    track.facts.pop();
    expect(() => Simulation.restore(omitted)).toThrow(/subscribed fact/);
  });
});
