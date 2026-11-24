import { environmentAtTick, REGIONS } from '../engine/Environment';
import type { ExperimentResult } from '../engine/types';

export const ENVIRONMENT_COLUMNS = ['engine_version', 'environment_mode', 'seasonal_phase', 'dry_stage', 'dry_region', 'dry_spells_started', 'dry_regions_since_previous_row'];

// Feed retained sample ticks in order. The first row includes any regional
// schedule preceding the oldest retained sample; each subsequent spell appears once.
export function sampleEnvironmentCSV(result: ExperimentResult) {
  let spellsWritten = 0;
  return (tick: number) => {
    const reading = environmentAtTick(result.config, tick);
    const newRegions = result.environment.dryRegions.slice(spellsWritten, reading.spellsStarted);
    spellsWritten = reading.spellsStarted;
    return [result.engineVersion, reading.mode, reading.phase, reading.dryStage, reading.dryRegion ?? '',
      reading.spellsStarted, Array.from(newRegions, digit => REGIONS[Number(digit)]).join(' ')];
  };
}
