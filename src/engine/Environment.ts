import { Random } from './Random';
import { terrainAt, type GeneratedTerrain } from './Terrain';
import type { ExperimentConfig, Vec2 } from './types';

export const REGIONS = ['northwest', 'northeast', 'southwest', 'southeast'] as const;
export type Region = typeof REGIONS[number];
export type EnvironmentMode = 'constant' | 'seasonal';
type Phase = 'growth' | 'scarcity' | 'recovery' | 'constant';
type DryStage = 'none' | 'onset' | 'peak' | 'recovery';
export const CYCLE_TICKS = 360;
const SCARCITY = 120, PEAK = 150, RECOVERY = 240, END = 300;
const MULBERRY_INCREMENT = 0x6d2b79f5;
const environmentSeed = (seed: number) => (seed ^ 0x73a9d44b) >>> 0;
export function environmentMode(value: unknown): EnvironmentMode {
  if (value === 'constant' || value === 'seasonal') return value;
  throw new Error('Environment must be constant or seasonal.');
}
export interface EnvironmentReading {
  mode: EnvironmentMode;
  cycle: number;
  phase: Phase;
  phaseStartTick: number;
  nextPhaseTick: number | null;
  dryRegion: Region | null;
  dryStage: DryStage;
  spellsStarted: number;
}
export interface EnvironmentState extends EnvironmentReading {
  randomState: number;
  lastRegion: Region | null;
}
export interface EnvironmentEvidence extends EnvironmentState {
  // One digit for each dry spell that has started, indexing REGIONS in onset order.
  dryRegions: string;
}
export function regionAt(point: Vec2, width: number, height: number): Region {
  const column = point.x < width / 2 ? 0 : 1, row = point.y < height / 2 ? 0 : 2;
  return REGIONS[row + column];
}
function read(mode: EnvironmentMode, tick: number, spellsStarted: number, lastRegion: Region | null): EnvironmentReading {
  if (mode === 'constant') return { mode, cycle: 0, phase: 'constant', phaseStartTick: 0, nextPhaseTick: null, dryRegion: null, dryStage: 'none', spellsStarted: 0 };
  const offset = tick % CYCLE_TICKS, start = tick - offset, cycle = start / CYCLE_TICKS + 1;
  const phase = offset < SCARCITY ? 'growth' : offset < RECOVERY ? 'scarcity' : 'recovery';
  const dryStage = offset < SCARCITY || offset >= END ? 'none' : offset < PEAK ? 'onset' : offset < RECOVERY ? 'peak' : 'recovery';
  const phaseStartTick = start + (phase === 'growth' ? 0 : phase === 'scarcity' ? SCARCITY : RECOVERY);
  const nextPhaseTick = start + (phase === 'growth' ? SCARCITY : phase === 'scarcity' ? RECOVERY : CYCLE_TICKS);
  return { mode, cycle, phase, phaseStartTick, nextPhaseTick, dryRegion: dryStage === 'none' ? null : lastRegion, dryStage, spellsStarted };
}
export function environmentTransition(reading: EnvironmentReading, tick: number) {
  if (reading.mode === 'constant') return null;
  switch (tick % CYCLE_TICKS) {
    case 0: return 'growth';
    case SCARCITY: return 'dry-onset';
    case PEAK: return 'dry-peak';
    case RECOVERY: return 'recovery';
    case END: return 'dry-end';
    default: return null;
  }
}
export class EnvironmentDynamics {
  private readonly random: Random;
  reading: EnvironmentReading;
  lastRegion: Region | null;
  constructor(readonly mode: EnvironmentMode, readonly seed: number, saved?: EnvironmentState) {
    this.random = new Random(saved?.randomState ?? environmentSeed(seed));
    this.lastRegion = saved?.lastRegion ?? null;
    if (saved) {
      const { randomState: _rng, lastRegion: _region, ...reading } = saved;
      this.reading = reading;
    } else this.reading = read(mode, 0, 0, null);
  }
  /** Called once after each completed tick. The reading governs the next interval. */
  advance(tick: number): void {
    const boundary = environmentTransition(this.reading, tick);
    if (!boundary) return;
    let count = this.reading.spellsStarted;
    if (boundary === 'dry-onset') {
      this.lastRegion = REGIONS[Math.floor(this.random.next() * REGIONS.length)];
      count++;
    }
    this.reading = read(this.mode, tick, count, this.lastRegion);
  }
  checkpoint(): EnvironmentState {
    return { ...this.reading, randomState: this.random.state, lastRegion: this.lastRegion };
  }
  evidence(): EnvironmentEvidence {
    return { ...this.checkpoint(), dryRegions: encodeSchedule(this.seed, this.reading.spellsStarted) };
  }
}
function encodeSchedule(seed: number, count: number): string {
  const rng = new Random(environmentSeed(seed));
  let record = '';
  for (let i = 0; i < count; i++) record += String(Math.floor(rng.next() * REGIONS.length));
  return record;
}
// Mulberry32 advances by addition before mixing each output. Jump directly to
// the final draw; checking a 10-million-tick checkpoint never steps the ecology.
export function environmentAtTick(config: ExperimentConfig, tick: number): EnvironmentState {
  const mode = config.environment ?? 'constant';
  const count = mode === 'seasonal' ? Math.floor(tick / CYCLE_TICKS) + Number(tick % CYCLE_TICKS >= SCARCITY) : 0;
  const rng = new Random(environmentSeed(config.seed) + Math.imul(Math.max(0, count - 1), MULBERRY_INCREMENT));
  const lastRegion = count ? REGIONS[Math.floor(rng.next() * REGIONS.length)] : null;
  return { ...read(mode, tick, count, lastRegion), lastRegion, randomState: rng.state };
}
function checkFields(input: unknown, expected: EnvironmentState | EnvironmentEvidence): void {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== Object.keys(expected).length ||
      !Object.entries(expected).every(([key, value]) => Object.hasOwn(input, key) && (input as Record<string,unknown>)[key] === value)) {
    throw new Error('Environmental schedule or random state disagrees with the seed and saved tick.');
  }
}
export function validateEnvironmentState(input: unknown, config: ExperimentConfig, tick: number): EnvironmentState {
  const expected = environmentAtTick(config, tick);
  checkFields(input, expected);
  return expected;
}
export function validateEnvironmentEvidence(input: unknown, config: ExperimentConfig, tick: number): EnvironmentEvidence {
  const state = environmentAtTick(config, tick);
  const expected = { ...state, dryRegions: encodeSchedule(config.seed, state.spellsStarted) };
  checkFields(input, expected);
  return expected;
}
export function biomeRegenerationFactor(terrain: GeneratedTerrain | undefined | null, point: Vec2): number {
  if (!terrain) return 1;
  if (terrain.biome === 'drylands') return .45;
  return terrainAt(terrain, point.x, point.y) === 'fertile' ? 1.25 : 1;
}
const exposure: Record<Region, number> = { northwest: .7, northeast: 1, southwest: .85, southeast: 1.15 };
function seasonalFactor(terrain: GeneratedTerrain | undefined | null, region: Region, phase: Phase): number {
  if (phase === 'constant') return 1;
  const biome = terrain?.biome;
  const sensitivity = exposure[region] * (biome === 'drylands' ? 1 : biome === 'wetlands' ? .55 : .8);
  return 1 + sensitivity * (phase === 'growth' ? .45 : phase === 'scarcity' ? -.8 : .22);
}
function eventFactor(reading: EnvironmentReading, region: Region): number {
  if (region !== reading.dryRegion) return 1;
  if (reading.dryStage === 'onset') return .45;
  if (reading.dryStage === 'peak') return .12;
  return .75;
}
export function pressureFactor(config: ExperimentConfig, reading: EnvironmentReading, terrain: GeneratedTerrain | undefined, point: Vec2): number {
  if (reading.mode === 'constant') return 1;
  const region = regionAt(point, config.world.width, config.world.height);
  return seasonalFactor(terrain, region, reading.phase) * eventFactor(reading, region);
}
export function localRegeneration(config: ExperimentConfig, terrain: GeneratedTerrain | undefined | null, reading: EnvironmentReading, point: Vec2) {
  const region = regionAt(point, config.world.width, config.world.height);
  const base = config.resources.regeneration, biomeFactor = biomeRegenerationFactor(terrain, point);
  const season = seasonalFactor(terrain, region, reading.phase), event = eventFactor(reading, region);
  return { region, base, biomeFactor, seasonalFactor: season, eventFactor: event, effective: base * biomeFactor * (season * event) };
}
