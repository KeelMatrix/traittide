import { ENVIRONMENT_COLUMNS, sampleEnvironmentCSV } from './environmentCSV';
import { BUILTIN_CONTROLLERS } from '../agents/controllers';
import { ENGINE_VERSION } from '../engine/Simulation';
import type { ExperimentConfig } from '../engine/types';
import { GENETICS_VERSION } from '../evolution/HereditaryGenetics';
import { parseExperimentValue } from './experimentFile';
import { exceedsByteLimit } from './jsonSize';
import { prepareNaturalCondition, naturalConfigurations, type NaturalSelectionCondition } from './NaturalSelection';
import { validateConfig } from './config';

export const STUDY_LIMITS = { seeds: 12, ticks: 18000, work: 120000, agentTicks: 80_000_000, history: 160, population: 500, bytes: 20_000_000 };
export interface StudySetup { config: ExperimentConfig; seeds: number[]; ticks: number; isogenic: boolean }
export interface StudyReport {
  format: 'traittide-study'; version: 2; engineVersion: string; geneticsVersion: string;
  setup: StudySetup;
  status: 'incomplete' | 'completed' | 'cancelled' | 'error';
  runs: NaturalSelectionCondition[];
}
export function parseStudySeeds(input: string): number[] {
  if (input.length > 160) throw new Error('Seed list is too long.');
  const tokens = input.split(',').map(token => token.trim());
  if (tokens.some(token => !/^\d+$/.test(token))) throw new Error('Use comma-separated unsigned integer seeds.');
  return validateSeeds(tokens.map(Number));
}
function validateSeeds(value: unknown): number[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > STUDY_LIMITS.seeds ||
      value.some(seed => !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)) {
    throw new Error('Choose 1–12 unsigned 32-bit seeds.');
  }
  if (new Set(value).size !== value.length) throw new Error('Study seeds must be unique.');
  return [...value];
}
export function studyWork(setup: StudySetup) { return setup.ticks * setup.seeds.length * (setup.isogenic ? 3 : 2); }

export function validateStudySetup(input: unknown): StudySetup {
  if (!input || typeof input !== 'object') throw new Error('Invalid study setup.');
  const source = input as StudySetup;
  const config = validateConfig(source.config), seeds = validateSeeds(source.seeds);
  if (typeof source.isogenic !== 'boolean') throw new Error('Isogenic setting must be true or false.');
  if (!Number.isInteger(source.ticks) || source.ticks < 1 || source.ticks > STUDY_LIMITS.ticks) throw new Error('Use 1–18,000 ticks per condition.');
  if (config.controllers.forager.id !== 'heritable-forager') throw new Error('Studies require the heritable forager policy.');
  const { mutationRate, mutationMagnitude } = config.controllers.forager.parameters;
  if (mutationRate <= 0 || mutationMagnitude <= 0) throw new Error('The enabled condition needs positive mutation probability and magnitude.');
  if (config.agents.population < 1 || config.agents.population > STUDY_LIMITS.population ||
      config.simulation.maxPopulation > 2000 || config.simulation.historyLimit > STUDY_LIMITS.history) {
    throw new Error('Studies allow 1–500 starting agents, a cap of 2,000, and up to 160 history samples per run.');
  }
  for (const { id } of Object.values(config.controllers)) {
    if (!BUILTIN_CONTROLLERS.some(controller => controller.id === id)) throw new Error(`Unknown controller: ${id}`);
  }
  const setup = { config, seeds, ticks: source.ticks, isogenic: source.isogenic };
  const work = studyWork(setup);
  if (work > STUDY_LIMITS.work || work * config.simulation.maxPopulation > STUDY_LIMITS.agentTicks) {
    throw new Error('Study work exceeds 120,000 ticks or 80 million maximum agent-ticks. Reduce seeds, horizon or population cap.');
  }
  return setup;
}
function plan(setup: StudySetup) {
  return setup.seeds.flatMap(seed => naturalConfigurations({ ...setup.config, seed }, true, setup.isogenic));
}
export class StudyRunner {
  readonly report: StudyReport;
  readonly totalTicks: number;
  doneTicks = 0;
  private readonly jobs;
  private active?: ReturnType<typeof prepareNaturalCondition>;
  private reference?: ReturnType<typeof prepareNaturalCondition>['initial'];
  private readonly createdAt = new Date().toISOString();

  constructor(input: unknown) {
    const setup = validateStudySetup(input);
    this.report = { format: 'traittide-study', version: 2, engineVersion: ENGINE_VERSION,
      geneticsVersion: GENETICS_VERSION, setup, status: 'incomplete', runs: [] };
    this.jobs = plan(setup);
    this.totalTicks = studyWork(setup);
  }
  advance(tickBudget: number): void {
    if (!Number.isSafeInteger(tickBudget) || tickBudget < 1 || tickBudget > 1000) throw new Error('Chunk must contain 1–1,000 ticks.');
    while (tickBudget > 0 && this.report.status === 'incomplete') {
      const condition = this.jobs[this.report.runs.length];
      if (!this.active) {
        this.active = prepareNaturalCondition(condition, condition.name === 'mutation-enabled' ? undefined : this.reference);
        if (condition.name === 'mutation-enabled') this.reference = this.active.initial;
      }
      const current = this.active, ticks = this.report.setup.ticks;
      const count = Math.min(ticks - current.simulation.tick, tickBudget);
      current.simulation.step(count);
      this.doneTicks += count;
      tickBudget -= count;
      if (current.simulation.tick === ticks) {
        this.report.runs.push(current.finish(this.createdAt));
        this.active = undefined;
        if (this.report.runs.length === this.jobs.length) this.report.status = 'completed';
      }
    }
  }
  stop(status: 'cancelled' | 'error'): void {
    if (this.report.status !== 'incomplete') return;
    this.report.status = status;
    this.active = undefined;
    this.reference = undefined;
  }
}
/** Indentation alone can push a valid study past the import limit. Keep all evidence even for larger exports. */
export function serializeStudy(report: StudyReport) {
  const json = JSON.stringify(report) + '\n';
  const warning = exceedsByteLimit(json, STUDY_LIMITS.bytes)
    ? 'The exported study exceeds the 20 MB import limit. Its data is intact, but TraitTide cannot reopen or verify this file.'
    : undefined;
  return { json, warning };
}
export function parseStudy(text: string): StudyReport {
  if (exceedsByteLimit(text, STUDY_LIMITS.bytes)) throw new Error('Study exceeds the 20 MB import limit.');
  const input: unknown = JSON.parse(text);
  if (!input || typeof input !== 'object') throw new Error('Invalid study file.');
  const candidate = input as StudyReport;
  if (candidate.format !== 'traittide-study' || candidate.version !== 2 ||
      candidate.engineVersion !== ENGINE_VERSION || candidate.geneticsVersion !== GENETICS_VERSION) throw new Error('Unsupported study format or version.');
  const setup = validateStudySetup(candidate.setup), jobs = plan(setup);
  if (!['incomplete', 'completed', 'cancelled', 'error'].includes(candidate.status) ||
      !Array.isArray(candidate.runs) || candidate.runs.length > jobs.length ||
      (candidate.status === 'completed') !== (candidate.runs.length === jobs.length)) throw new Error('Study status and completed runs disagree.');
  let reference: ReturnType<typeof prepareNaturalCondition>['initial'] | undefined;
  const runs = candidate.runs.map((row, index) => {
    const job = jobs[index];
    if (row?.name !== job.name) throw new Error('Study conditions must match the scheduled order.');
    if (row.result?.ticks !== setup.ticks || row.result?.commands?.length !== 0) throw new Error('Study run horizon or commands do not match the plan.');
    const result = parseExperimentValue(row.result).result;
    if (!result?.genetics || JSON.stringify(result.config) !== JSON.stringify(job.config)) {
      throw new Error('Study run configuration is inconsistent.');
    }
    const prepared = prepareNaturalCondition(job, job.name === 'mutation-enabled' ? undefined : reference);
    if (job.name === 'mutation-enabled') reference = prepared.initial;
    if (row.initialEnvironmentHash !== prepared.initialEnvironmentHash || row.founderGenomeHash !== prepared.founderGenomeHash) {
      throw new Error('Study starting-state fingerprints are inconsistent.');
    }
    return { name: job.name, result, initialEnvironmentHash: prepared.initialEnvironmentHash, founderGenomeHash: prepared.founderGenomeHash };
  });
  return { format: 'traittide-study', version: 2, engineVersion: ENGINE_VERSION, geneticsVersion: GENETICS_VERSION,
    status: candidate.status, setup, runs };
}

export const STUDY_METRICS = {
  population: 'Final population', foragers: 'Final heritable foragers', extinction: 'Forager extinction (0 or 1)',
  births: 'Total births', deaths: 'Total deaths', lineages: 'Living lineages', diversity: 'Genome diversity',
} as const;
export type StudyMetric = keyof typeof STUDY_METRICS;
export function completedStudyPairs(report: Pick<StudyReport, 'setup' | 'runs'>) {
  return report.setup.seeds.flatMap(seed => {
    const enabled = report.runs.find(row => row.result.config.seed === seed && row.name === 'mutation-enabled');
    const disabled = report.runs.find(row => row.result.config.seed === seed && row.name === 'mutation-disabled');
    if (!enabled || !disabled || enabled.initialEnvironmentHash !== disabled.initialEnvironmentHash ||
        enabled.founderGenomeHash !== disabled.founderGenomeHash) return [];
    const reference = report.runs.find(row => row.result.config.seed === seed && row.name === 'isogenic' &&
      row.initialEnvironmentHash === enabled.initialEnvironmentHash);
    return [{ seed, enabled, disabled, reference }];
  });
}
export function studyValues(run: NaturalSelectionCondition): Record<StudyMetric, number | null> {
  const { summary, genetics } = run.result;
  const { initial, final: genes } = genetics!;
  const extinction = initial.population ? Number(genes.population === 0) : null;
  return { population: summary.population, foragers: genes.population, extinction,
    births: summary.births, deaths: summary.deaths, lineages: genes.livingLineages, diversity: genes.population ? genes.diversity : null };
}
export function aggregateStudy(report: Pick<StudyReport, 'setup' | 'runs'>) {
  const pairs = completedStudyPairs(report).map(({ seed, enabled, disabled }) => ({
    seed, a: studyValues(enabled), b: studyValues(disabled),
  }));
  const metrics = (Object.keys(STUDY_METRICS) as StudyMetric[]).map(key => {
    const differences = pairs.flatMap(({ seed, a, b }) => {
      const x = a[key], y = b[key];
      return x === null || y === null ? [] : [{ seed, value: x - y }];
    });
    const count = differences.length;
    const mean = count ? differences.reduce((sum, row) => sum + row.value, 0) / count : null;
    const sd = count >= 2 ? Math.sqrt(differences.reduce((sum, row) => sum + (row.value - mean!) ** 2, 0) / (count - 1)) : null;
    return { key, differences, count, mean, sd, excluded: report.setup.seeds.length - count };
  });
  return { matched: pairs.length, excluded: report.setup.seeds.length - pairs.length, metrics };
}

export function studyCSV(report: StudyReport): string {
  const keys = Object.keys(STUDY_METRICS) as StudyMetric[];
  const rows = ['seed,condition,run_status,ticks,state_hash,' + [...keys, ...ENVIRONMENT_COLUMNS].join(',')];
  for (const job of plan(report.setup)) {
    const run = report.runs.find(row => row.name === job.name && row.result.config.seed === job.config.seed);
    const values = run && studyValues(run);
    const environment = run ? sampleEnvironmentCSV(run.result)(run.result.ticks) : ENVIRONMENT_COLUMNS.map(() => '');
    rows.push([job.config.seed, job.name, run ? 'completed' : report.status === 'completed' ? 'incomplete' : report.status,
      run?.result.ticks ?? '', run?.result.stateHash ?? '', ...keys.map(key => values?.[key] ?? ''), ...environment].join(','));
  }
  return rows.join('\n') + '\n';
}
