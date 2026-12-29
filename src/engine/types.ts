import type { ChronicleView, ChronicleEvidence } from '../analytics/Chronicle';
import type { GeneticsMetrics, GeneticsState } from '../analytics/Genetics';
import type { GeneticsResearchSnapshot } from '../analytics/ResearchSnapshot';
import type { HabitatRecipe, TerrainKind } from './Terrain';
import type { EnvironmentEvidence, EnvironmentMode, EnvironmentReading } from './Environment';
import type { HabitatEdit } from './HabitatEdit';

export const ENGINE_VERSION = '1.4.0';
export const SPECIES = ['forager', 'cooperator', 'hunter', 'random'] as const;
export type Species = typeof SPECIES[number];
export type Behavior = 'searching' | 'foraging' | 'fleeing' | 'hunting' | 'resting' | 'sharing';
export interface Vec2 { x: number; y: number }
export interface Traits { speed: number; perception: number; maxEnergy: number; maxAge: number; genome?: number[] }
export interface Memory { food: (Vec2 & { id: number; seenTick: number }) | null; heading: number }
export interface Agent extends Vec2 {
  id: number; parentId: number | null; generation: number; lineageId?: number; species: Species; controller: string;
  vx: number; vy: number; angle: number; energy: number; health: number; age: number;
  traits: Traits; behavior: Behavior; targetId: number | null; memory: Memory;
  cooldown: number; reproductionCooldown: number; distance: number;
  perceived: { food: number; allies: number; threats: number }; recentActions: string[];
}
export interface Food extends Vec2 { id: number; amount: number; capacity: number }
export interface Obstacle extends Vec2 { id: number; radius: number }
export interface AgentView extends Vec2 { id: number; species: Species; energy: number; health: number; foodMemory: Memory['food'] }
export interface AgentObservation {
  tick: number; dt: number; self: Readonly<Agent>; food: ReadonlyArray<Readonly<Food>>;
  allies: ReadonlyArray<Readonly<AgentView>>; threats: ReadonlyArray<Readonly<AgentView>>;
  prey: ReadonlyArray<Readonly<AgentView>>; obstacles: ReadonlyArray<Readonly<Obstacle>>;
  world: Readonly<{ width: number; height: number }>; reproductionThreshold: number;
  terrain?: { ground: TerrainKind; probes: ReadonlyArray<Readonly<Vec2> & { available: boolean }> };
}
export interface AgentAction {
  steering: Vec2; throttle: number; behavior: Behavior; targetId?: number | null;
  eat?: number; attack?: number; share?: number; reproduce?: boolean;
  remember?: Memory['food']; heading?: number;
}
export interface ControllerContext { random: () => number; parameters: Readonly<Record<string, number>> }
export interface AgentController { readonly id: string; readonly version: string; decide(observation: AgentObservation, context: ControllerContext): AgentAction }
export interface ExperimentConfig {
  environment?: EnvironmentMode;
  version: 1 | 2; name: string; seed: number;
  world: { width: number; height: number; obstacles: number; habitat?: HabitatRecipe };
  simulation: { fixedDeltaTime: number; decisionInterval: number; sampleInterval: number; historyLimit: number; maxPopulation: number };
  agents: { population: number; hunterRatio: number; cooperativeRatio: number; randomRatio: number; speed: number; perception: number; metabolism: number; reproductionThreshold: number; maxAge: number; predatorEfficiency: number };
  resources: { count: number; capacity: number; regeneration: number };
  controllers: Record<Species, { id: string; parameters: Record<string, number> }>;
}
export interface LiveParameters { regeneration?: number; metabolism?: number; predatorEfficiency?: number }
export type ExternalCommand = { tick: number; type: 'environment'; values: LiveParameters }
  | { tick: number; type: 'habitat'; values: HabitatEdit };
export interface Counters {
  introductions?: number;
  births: number; deaths: number; starvation: number; predation: number; oldAge: number;
  feedingEvents: number; huntingEvents: number; sharingEvents: number; energyShared: number;
  foodConsumed: number; survivalTotal: number; distanceTotal: number;
  behaviorSeconds: Record<Behavior, number>;
}
export interface Metrics {
  tick: number; time: number; population: number; species: Record<Species, number>;
  averageEnergy: number; medianEnergy: number; averageAge: number; availableFood: number;
  totalFoodEnergy: number; growthRate: number; averageSurvival: number | null;
  births: number; deaths: number; foodConsumed: number; averageDistance: number;
  behaviors: Record<Behavior, number>; counters: Counters;
}
/** Recent observed interactions for display. Counts in Metrics remain authoritative totals. */
export interface WorldEvent extends Vec2 {
  tick: number;
  kind: 'birth' | 'death' | 'feeding' | 'hunting' | 'sharing';
  agentId: number;
}
/** The live charts need only these fields. Reports and checkpoints retain complete samples. */
export type ChartSample = Pick<Metrics, 'tick' | 'time' | 'population' | 'species' | 'averageEnergy' | 'availableFood'>;
export interface SimulationSnapshot {
  chronicle?: ChronicleView;
  environment: EnvironmentReading;
  terrainRevision?: number;
  terrainId?: string;
  events?: WorldEvent[];
  tick: number; time: number; config: ExperimentConfig; agents: Agent[]; food: Food[]; obstacles: Obstacle[];
  metrics: Metrics; history: ChartSample[]; genetics?: GeneticsMetrics; geneticsResearch?: GeneticsResearchSnapshot;
}
export interface ExperimentResult {
  chronicle?: ChronicleEvidence;
  environment: EnvironmentEvidence;
  worldId?: string;
  format: 'traittide-result'; version: 2; engineVersion: string; controllerVersions: Record<string, string>;
  name: string; createdAt: string; config: ExperimentConfig; commands: ExternalCommand[];
  ticks: number; summary: Metrics; series: Metrics[]; stateHash: string; genetics?: GeneticsState;
}
