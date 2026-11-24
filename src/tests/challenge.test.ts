import { describe,expect,it } from 'vitest';
import { Simulation } from '../engine/Simulation';
import { MAX_WORLD_TICKS } from '../engine/Checkpoint';
import { cellAt } from '../engine/Terrain';
import { livingWorldConfig } from '../experiments/livingWorld';
import { ChallengeSession, comparableChallenges, createChallenge, MAX_CHALLENGE_BYTES, parseChallengeFile,
  validateChallenge, verifyChallenge, type ChallengeSpec } from '../challenges/Challenge';

function habitat(population = 0) {
  const c = livingWorldConfig('meadow',24);
  Object.assign(c.world,{width:240,height:240,obstacles:0});
  Object.assign(c.agents,{population,hunterRatio:0,cooperativeRatio:0,randomRatio:0,reproductionThreshold:60,metabolism:.3});
  Object.assign(c.simulation,{maxPopulation:32,decisionInterval:7,sampleInterval:19,historyLimit:5});
  c.resources.count = 1;
  return new Simulation(c);
}
const base: ChallengeSpec = {
  title:'A small refuge',description:'',duration:5,budget:6,completion:'deadline',requiredPhase:'any',
  costs:{sanctuary:2,'erase-sanctuary':1},objectives:[{metric:'sanctuaryCells',min:2,holdTicks:4}],
};
const session = (sim = habitat(),spec = base) => new ChallengeSession(createChallenge(sim.checkpoint(),spec),'attempt-A');
const json = <T>(x: T): T => JSON.parse(JSON.stringify(x));
describe('measured ecological challenges', () => {
  it('counts changed cells, sequence order and consecutive full intervals by hand', () => {
    const r = session();
    expect(r.progress()).toMatchObject({remaining:6,elapsed:0,measurements:{sanctuaryCells:0}});
    r.step(); r.intervene({tool:'sanctuary',cells:[10,11]});
    expect(r.progress()).toMatchObject({remaining:2,objectives:[{value:2,streak:0,satisfied:false}]});
    r.step(3);
    expect(r.progress()).toMatchObject({elapsed:4,status:'active',objectives:[{streak:3,satisfied:false}]});
    r.step(300);
    expect(r.progress()).toMatchObject({elapsed:5,remaining:2,spent:4,status:'succeeded',objectives:[{streak:4,satisfied:true}]});
    expect(r.evidence().commands).toEqual([{sequence:1,tick:1,elapsed:1,cost:4,action:{tool:'sanctuary',cells:[10,11]}}]);
    expect(verifyChallenge(json(r.evidence())).matched).toBe(true);
    const before = r.evidence();
    expect(() => r.intervene({tool:'erase-sanctuary',cells:[10]})).toThrow(/ended/);
    expect(() => r.abandon()).toThrow(/ended/);
    expect(r.evidence()).toEqual(before);
  });
  it('resets a broken streak even when two accepted edits share a tick', () => {
    const d = {...base,budget:8,completion:'immediate' as const};
    const r = session(habitat(),d);
    r.intervene({tool:'sanctuary',cells:[10,11]}); r.step(2);
    r.intervene({tool:'erase-sanctuary',cells:[11]});
    r.intervene({tool:'sanctuary',cells:[11]});
    expect(r.progress().objectives[0].streak).toBe(0);
    expect(r.evidence().commands.map(c=>[c.elapsed,c.sequence,c.cost])).toEqual([[0,1,4],[2,2,1],[2,3,2]]);
    r.step(3);
    expect(r.progress()).toMatchObject({status:'failed',remaining:1,objectives:[{streak:3,satisfied:false}]});
    const tampered = json(r.evidence()); tampered.commands.reverse();
    expect(verifyChallenge(tampered)).toMatchObject({matched:false});
  });
  it('awards immediate success at the start or an accepted edit, and success before deadline failure', () => {
    const start = habitat();
    const ready = session(start,{...base,completion:'immediate',objectives:[{metric:'foodSites',min:1,holdTicks:0}]});
    expect(ready.progress()).toMatchObject({elapsed:0,status:'succeeded'});
    const edit = session(start,{...base,completion:'immediate',objectives:[{metric:'sanctuaryCells',min:1,holdTicks:0}]});
    edit.intervene({tool:'sanctuary',cells:[12]});
    expect(edit.progress()).toMatchObject({elapsed:0,status:'succeeded',remaining:4});
    const fail = session(); fail.step(5);
    expect(fail.progress().status).toBe('failed');
    expect(() => fail.intervene({tool:'sanctuary',cells:[11,12]})).toThrow(/ended/);
    const phase = habitat(); phase.step(119);
    const crossing = session(phase,{...base,duration:1,requiredPhase:'scarcity',objectives:[{metric:'foodSites',min:1,holdTicks:1}]});
    crossing.step(); expect(crossing.progress()).toMatchObject({tick:120,elapsed:1,status:'succeeded'});
  });
  it('rejects disallowed, partial no-op, unaffordable or geometrically invalid transactions without touching either state', () => {
    const s = habitat(8), food = s.world.food[0], occupied = cellAt(s.world.terrain!,food.x,food.y);
    const r = session(s,{...base,costs:{...base.costs,water:1,regeneration:1,introduce:1}});
    r.intervene({tool:'sanctuary',cells:[10]});
    const before = r.evidence();
    for (const apply of [
      () => r.intervene({tool:'plant',cells:[25]}),
      () => r.intervene({tool:'sanctuary',cells:[10,11]}),
      () => r.intervene({tool:'sanctuary',cells:[12,13,14]}),
      () => r.intervene({tool:'water',cells:[25,occupied]}),
      () => r.intervene({tool:'regeneration',value:s.config.resources.regeneration}),
      () => r.intervene({tool:'regeneration',value:Infinity}),
      () => r.intervene({tool:'introduce',species:'cooperator',cells:[25,25]}),
    ]) {
      expect(apply).toThrow(); expect(r.evidence()).toEqual(before);
    }
    r.intervene({tool:'regeneration',value:8});
    expect(r.progress().spent).toBe(3);
  });
  it('separates original families, all living families, represented species, natural births and introductions', () => {
    const s = habitat(4); s.step(383);
    expect(s.counters.births).toBeGreaterThan(0);
    const def = createChallenge(s.checkpoint(),{...base,budget:10,costs:{introduce:2},objectives:[{metric:'originalFamilies',min:1,holdTicks:0}]});
    const r = new ChallengeSession(def,'identity');
    const before = r.progress().measurements;
    expect(before.births).toBe(0);
    expect(before.speciesDiversity).toBe(1);
    r.intervene({tool:'introduce',species:'forager',cells:[22]});
    r.intervene({tool:'introduce',species:'hunter',cells:[23]});
    const after = r.progress().measurements;
    expect(after).toMatchObject({births:0,population:before.population+2,prey:before.prey+1,speciesDiversity:2,
      originalFamilies:before.originalFamilies,livingFamilies:before.livingFamilies+1});
    expect(r.simulation.counters.introductions).toBe(2);
  });
  it('copies the full edited live scarcity checkpoint, preserves source, and continues across chunks and saved intervals', () => {
    const s = habitat(4); s.step(149); s.applyHabitat({tool:'sanctuary',cells:[20]});
    const saved = json(s.checkpoint());
    const def = createChallenge(saved,{...base,duration:250,requiredPhase:'growth'});
    const a = new ChallengeSession(def,'A'), b = new ChallengeSession(json(def),'B');
    expect(json(a.simulation.checkpoint())).toEqual(saved);
    a.intervene({tool:'sanctuary',cells:[21]}); b.intervene({tool:'sanctuary',cells:[21]});
    a.step(250); b.step(31);
    const continued = ChallengeSession.resume(json(b.evidence()));
    for (const n of [3,17,100,99]) continued.step(n);
    expect({...json(continued.evidence()),attemptId:'A'}).toEqual(json(a.evidence()));
    expect(s.checkpoint()).toEqual(saved);
    expect(saved.environment.dryStage).toBe('onset');
    expect(a.progress()).toMatchObject({tick:399,elapsed:250,status:'succeeded'});
    expect(a.simulation.snapshot().chronicle!.recent.length).toBeLessThanOrEqual(128);
  });
  it('counts actual reopened deep water and live food energy from the frozen state', () => {
    const s = habitat();
    const plant = s.world.food[0], where = cellAt(s.world.terrain!,plant.x,plant.y);
    const wet = where === 22 ? 23 : 22;
    s.applyHabitat({tool:'water',cells:[wet]});
    const r = session(s,{...base,costs:{crossing:1},objectives:[{metric:'restoredCrossings',min:1,holdTicks:0}]});
    r.intervene({tool:'crossing',cells:[10]});
    expect(r.progress().measurements.restoredCrossings).toBe(0);
    r.intervene({tool:'crossing',cells:[wet]});
    expect(r.progress().measurements).toMatchObject({restoredCrossings:1,foodEnergy:plant.amount});
  });
  it('retains original and recomputed claims and reports the first mismatched field', () => {
    const r = session();
    r.intervene({tool:'sanctuary',cells:[22,23]}); r.step(2); r.abandon();
    const e = json(r.evidence()), original = json(e);
    expect(verifyChallenge(e)).toMatchObject({matched:true});
    e.commands[0].cost = 1; e.progress.status = 'succeeded';
    const v = verifyChallenge(e);
    expect(v.original.commands[0].cost).toBe(1);
    expect(v.recomputed).toEqual(original);
    expect(v.mismatch).toContain('commands[0].cost');
    expect(() => ChallengeSession.resume(e)).toThrow(/mismatch/);
    for (const edit of [(t: typeof e) => {t.progress.objectives[0].streak++},
      (t: typeof e) => {t.checkpoint.randomState++},(t: typeof e) => {t.progress.status='failed'},
      (t: typeof e) => {t.abandonedAt=null},(t: typeof e) => {t.format='traittide-attempt'}]) {
      const copy = json(original); edit(copy);
      expect(verifyChallenge(copy).matched).toBe(false);
    }
  });
  it('validates horizon, solvability bounds, workload, identity, version, objective schema and missing origins', () => {
    const s = habitat(), cp = s.checkpoint(), d = createChallenge(cp,base);
    for (const spec of [{duration:0},{duration:3601},{budget:-1},{costs:{water:-1}},
      {costs:{teleport:1}}, {requiredPhase:'scarcity'},
      {objectives:[{metric:'originalFamilies',min:1,holdTicks:0}]},{objectives:[{metric:'sanctuaryCells',min:4,holdTicks:0}]},
      {objectives:[{metric:'births',min:1,holdTicks:0}]},{objectives:[{metric:'foodEnergy',min:2,holdTicks:6}]},
      {objectives:[{metric:'foodSites',min:1,holdTicks:0,expression:'invalid'}]}]) {
      expect(()=>createChallenge(cp,{...base,...spec} as ChallengeSpec)).toThrow();
    }
    expect(()=>validateChallenge({...d,baseline:{...d.baseline,population:100}})).toThrow(/baseline/);
    expect(()=>validateChallenge({...d,id:'other'})).toThrow(/identity/);
    expect(()=>parseChallengeFile(JSON.stringify({...d,version:2}))).toThrow(/Unsupported/);
    expect(()=>parseChallengeFile(' '.repeat(MAX_CHALLENGE_BYTES+1))).toThrow(/MiB/);
    expect(()=>parseChallengeFile('{"broken"')).toThrow(/JSON/);
    expect(()=>createChallenge({...cp,tick:MAX_WORLD_TICKS},base)).toThrow(/absolute world tick/);
    expect(()=>createChallenge(cp,{...base,costs:{sanctuary:4,plant:3},objectives:[
      {metric:'sanctuaryCells',min:1,holdTicks:0},{metric:'foodSites',min:2,holdTicks:0},
    ]})).toThrow(/combined/);
    const heavy = livingWorldConfig('meadow',24);
    Object.assign(heavy.simulation,{sampleInterval:1,historyLimit:5000});
    expect(()=>createChallenge(new Simulation(heavy).checkpoint(),{...base,duration:3600})).toThrow(/700 metric/);
  });
  it('uses all start-state and rule fields for comparison independent of JSON key order or display title', () => {
    const s = habitat(), cp = s.checkpoint(), a = createChallenge(cp,base);
    const renamed = createChallenge(cp,{...base,title:'Another title',costs:{'erase-sanctuary':1,sanctuary:2}});
    expect(comparableChallenges(a,renamed)).toBe(true);
    s.step(); const changed = createChallenge(s.checkpoint(),base);
    expect(comparableChallenges(a,changed)).toBe(false);
    const otherRules = createChallenge(cp,{...base,budget:7});
    expect(comparableChallenges(a,otherRules)).toBe(false);
    expect(comparableChallenges(a,{...changed,id:a.id})).toBe(false);
    expect(json(cp)).toEqual(json(a.start));
    expect(Object.isFrozen(a.objectives[0])).toBe(true);
  });
  it('retains held time after chronicle pruning and enforces the accepted-command ceiling without mutation', () => {
    const r = session(habitat(4),{...base,duration:500,budget:1000,costs:{regeneration:1},
      objectives:[{metric:'foodSites',min:1,holdTicks:500}]});
    r.step(100);
    for (let i=0; i<256; i++) r.intervene({tool:'regeneration',value:1+i%2});
    const saved = json(r.evidence()), chronicle = saved.checkpoint.chronicle!;
    expect(chronicle.nextId).toBeGreaterThan(256);
    expect(chronicle.recent).toHaveLength(128);
    expect(chronicle.counts.intervention).toBe(256);
    expect(saved.progress.objectives[0].streak).toBe(100);
    expect(()=>r.intervene({tool:'regeneration',value:3})).toThrow(/256/);
    expect(json(r.evidence())).toEqual(saved);
    const resumed = ChallengeSession.resume(saved);
    resumed.step(400);
    expect(resumed.progress()).toMatchObject({status:'succeeded',spent:256,objectives:[{streak:500}]});
    expect(verifyChallenge(json(resumed.evidence())).matched).toBe(true);
  });
  it('preserves original-family extinction when a later introduction establishes another lineage', () => {
    const c = livingWorldConfig('meadow',25);
    Object.assign(c.agents,{population:1,hunterRatio:0,cooperativeRatio:0,randomRatio:0,maxAge:5,reproductionThreshold:180});
    const r = session(new Simulation(c),{...base,duration:200,costs:{introduce:1},
      objectives:[{metric:'originalFamilies',min:1,holdTicks:0}]});
    r.step(190);
    expect(r.progress().measurements).toMatchObject({population:0,originalFamilies:0,livingFamilies:0});
    const s = r.simulation, t = s.world.terrain!;
    const site = s.world.food[0];
    const i = cellAt(t,site.x,site.y);
    r.intervene({tool:'introduce',cells:[i],species:'forager'});
    r.step(10);
    expect(r.progress()).toMatchObject({status:'failed',measurements:{population:1,originalFamilies:0,livingFamilies:1,births:0}});
  });
});
