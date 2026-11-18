import type { AgentController } from '../engine/types';
import { genomeToParameters, validateGenome } from '../evolution/Genome';
import { decideForager } from './EvolvedForager';

/** Every individual expresses its own genome; shared controller parameters cannot override it. */
export const heritableForager: AgentController = {
  id: 'heritable-forager', version: '1.0.0',
  decide(observation, context) {
    const genome = validateGenome(observation.self.traits.genome);
    return decideForager(observation, context.random, genomeToParameters(genome));
  },
};
