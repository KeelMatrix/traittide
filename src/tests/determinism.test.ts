import { expect, it } from 'vitest';
import { Simulation } from '../engine/Simulation';
import { presetConfig } from '../experiments/config';

it('matches the Chromium production-worker reference after 3,000 ticks', () => {
  // Captured from the built UI and independently reproduced by the Node CLI.
  // A deliberate physics/policy change requires a version and reference review.
  const simulation = new Simulation(presetConfig('balanced', 42));
  simulation.step(3000);
  expect(simulation.metrics().population).toBe(101);
  expect(simulation.stateHash()).toBe('4c57df14');
});
