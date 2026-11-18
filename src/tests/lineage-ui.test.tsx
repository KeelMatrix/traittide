import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ForagerPolicyControl } from '../components/ForagerPolicyControl';
import { LineageObservatory } from '../components/LineageObservatory';
import { Simulation } from '../engine/Simulation';
import type { SimulationSnapshot } from '../engine/types';
import { DEFAULT_GENETICS_PARAMETERS } from '../evolution/HereditaryGenetics';
import { cloneConfig, DEFAULT_CONFIG } from '../experiments/config';

function configuration(population = 2) {
  const config = cloneConfig(DEFAULT_CONFIG);
  Object.assign(config.world, { width: 300, height: 300, obstacles: 0 });
  Object.assign(config.agents, { population, hunterRatio: 0, cooperativeRatio: 0, randomRatio: 0, metabolism: 0 });
  config.resources.count = 0;
  config.controllers.forager = { id: 'heritable-forager', parameters: { ...DEFAULT_GENETICS_PARAMETERS } };
  return config;
}

function renderObservatory(snapshot: SimulationSnapshot, selectedLineageId: number | null = null, selectedAgentId: number | null = null) {
  return renderToStaticMarkup(<LineageObservatory snapshot={snapshot} selectedLineageId={selectedLineageId} selectedAgentId={selectedAgentId}
    onLineage={() => {}} onInspect={() => {}} onFreeze={() => {}} onExport={() => {}}/>);
}

function strategyButtonAttributes(markup: string) {
  const button = [...markup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].find(match => match[2].includes('Export agent strategy'));
  expect(button, 'The strategy export button should be present').toBeDefined();
  return button![1];
}

describe('lineage observatory presentation', () => {
  it('identifies undefined founder means when no heritable founders were initialized', () => {
    const simulation = new Simulation(configuration(0));
    const markup = renderObservatory(simulation.snapshot());
    expect(markup).toContain('This configuration has no heritable founders. Founder and living gene means are undefined.');
    expect(markup).not.toContain('class="lineage-gene-values"');
    expect(markup).not.toMatch(/NaN|Infinity/);
    expect(strategyButtonAttributes(markup)).toContain('disabled');
  });

  it('shows no living mean for an extinct lineage while retaining its founder genome', () => {
    const simulation = new Simulation(configuration(1));
    const founder = simulation.agents[0];
    founder.health = 0;
    simulation.step();
    const snapshot = simulation.snapshot();
    expect(snapshot.genetics!.population).toBe(0);
    expect(snapshot.genetics!.extinctLineages).toBe(1);
    const markup = renderObservatory(snapshot, founder.lineageId!);
    expect(markup).toContain('No living heritable foragers. Gene means are undefined.');
    expect(markup).toContain('This lineage has no living descendants. Its founder genome remains available for comparison.');
    expect(markup).toContain('Extinct at tick 1');
    const comparisons = [...markup.matchAll(/class="lineage-gene-values">([\s\S]*?)<\/span>/g)];
    expect(comparisons).toHaveLength(16); // Eight population genes and eight selected-family genes.
    for (const comparison of comparisons) expect(comparison[1]).toMatch(/^\d+\.\d{3} <small>→<\/small> —$/);
    expect(strategyButtonAttributes(markup)).toContain('disabled');
    expect(markup).not.toMatch(/NaN|Infinity/);
  });

  it('allows exporting a selected living agent when a different highlighted family is extinct', () => {
    const simulation = new Simulation(configuration());
    const extinctFounder = simulation.agents[0], survivor = simulation.agents[1];
    extinctFounder.health = 0;
    simulation.step();
    const snapshot = simulation.snapshot();
    expect(snapshot.genetics!.population).toBe(1);
    expect(snapshot.genetics!.extinctLineages).toBe(1);
    const markup = renderObservatory(snapshot, extinctFounder.lineageId!, survivor.id);
    expect(markup).toContain('Extinct at tick 1');
    expect(markup).toContain(`Agent #${survivor.id} · lineage #${survivor.lineageId} · generation 0.`);
    expect(strategyButtonAttributes(markup)).not.toContain('disabled');
  });
});

describe('forager policy controls presentation', () => {
  it('renders accessible genetics controls with the exact legal ranges and defaults', () => {
    const markup = renderToStaticMarkup(<ForagerPolicyControl draft={configuration()} onChange={() => {}}/>);
    expect(markup).toContain('Original rule-based');
    expect(markup).toContain('Heritable genomes');
    expect(markup).toContain('Fixed evolved parameters');
    const inputs = [...markup.matchAll(/<input\b[^>]*>/g)].map(match => match[0]);
    for (const [label, maximum, initial] of [
      ['Founder diversity', 0.5, DEFAULT_GENETICS_PARAMETERS.founderSpread],
      ['Mutation probability', 1, DEFAULT_GENETICS_PARAMETERS.mutationRate],
      ['Mutation magnitude', 0.5, DEFAULT_GENETICS_PARAMETERS.mutationMagnitude],
    ] as const) {
      const input = inputs.find(tag => tag.includes(`aria-label="${label}"`));
      expect(input).toBeDefined();
      expect(input).toContain('type="range"');
      expect(input).toContain('min="0"');
      expect(input).toContain(`max="${maximum}"`);
      expect(input).toContain('step="0.01"');
      expect(input).toContain(`value="${initial}"`);
      expect(input).toContain('aria-describedby=');
    }
    expect(markup).toContain('Disable mutation');
    expect(markup).toContain('Isogenic control');
    expect(markup).toContain('Restore genetics defaults');
    expect(markup).toContain('Draft only. Use Apply &amp; restart');
  });

  it('retains an unknown imported controller as the selected option', () => {
    const config = configuration();
    config.controllers.forager = { id: 'custom-forager', parameters: { caution: 0.3 } };
    const markup = renderToStaticMarkup(<ForagerPolicyControl draft={config} onChange={() => { throw new Error('Rendering must not change the draft.'); }}/>);
    expect(markup).toContain('<option value="custom-forager" selected="">Imported policy: custom-forager</option>');
    expect(markup).toContain('This imported controller is retained until you select another policy.');
    expect(config.controllers.forager).toEqual({ id: 'custom-forager', parameters: { caution: 0.3 } });
  });
});
