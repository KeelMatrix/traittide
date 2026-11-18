import type { GeneticsMetrics, GeneticsState } from '../analytics/Genetics';

export function retainedEvidence(genetics: GeneticsState): GeneticsMetrics[] {
  const samples = [...genetics.history];
  if (samples[0]?.tick !== genetics.initial.tick) samples.unshift(genetics.initial);
  if (samples.at(-1)?.tick !== genetics.final.tick) samples.push(genetics.final);
  return samples;
}

export function hereditaryObservations(genetics: GeneticsState): string[] {
  const { initial, final } = genetics;
  const notes: string[] = [];
  if (initial.population === 0) notes.push('No heritable founders were present.');
  else {
    if (final.heritableBirths === 0) notes.push('No heritable offspring were produced. Inherited mutation had no opportunity to act.');
    else if (final.mutatedOffspring === 0) notes.push('Heritable offspring were produced, but none had changed genomes.');
    if (final.population === 0) notes.push('The hereditary population became extinct.');
  }
  if (final.time <= 20) notes.push('This short observation window covers only early ecological dynamics.');
  return notes;
}
