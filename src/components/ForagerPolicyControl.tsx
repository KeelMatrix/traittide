import { useEffect, useId, useRef } from 'react';
import { Dna } from 'lucide-react';
import type { ExperimentConfig } from '../engine/types';
import { DEFAULT_GENOME, genomeToParameters } from '../evolution/Genome';
import { DEFAULT_GENETICS_PARAMETERS, type GeneticsParameters } from '../evolution/HereditaryGenetics';
import './ForagerPolicyControl.css';

interface Props {
  draft: ExperimentConfig;
  onChange(config: ExperimentConfig): void;
}

const POLICIES = [
  { id: 'forager', label: 'Original rule-based' },
  { id: 'heritable-forager', label: 'Heritable genomes' },
  { id: 'evolved-forager', label: 'Fixed evolved parameters' },
] as const;

const GENETICS_CONTROLS: { key: keyof GeneticsParameters; label: string; max: number; help: string }[] = [
  { key: 'founderSpread', label: 'Founder diversity', max: 0.5, help: 'Bounded variation around the default genome. Zero gives identical founders.' },
  { key: 'mutationRate', label: 'Mutation probability', max: 1, help: 'Probability of mutation for each gene at birth. Zero disables mutation.' },
  { key: 'mutationMagnitude', label: 'Mutation magnitude', max: 0.5, help: 'Largest possible change to a normalized gene at birth, clipped to its valid bounds.' },
];

/** Changes only the draft forager policy. Applying the draft remains an explicit restart. */
export function ForagerPolicyControl({ draft, onChange }: Props) {
  const inputId = useId();
  const policy = draft.controllers.forager;
  const rememberedEvolved = useRef<Record<string, number>>(
    policy.id === 'evolved-forager' ? { ...policy.parameters } : genomeToParameters(DEFAULT_GENOME),
  );
  const rememberedGenetics = useRef<Record<string, number>>(
    policy.id === 'heritable-forager' ? { ...policy.parameters } : { ...DEFAULT_GENETICS_PARAMETERS },
  );

  useEffect(() => {
    if (policy.id === 'evolved-forager') rememberedEvolved.current = { ...policy.parameters };
    if (policy.id === 'heritable-forager') rememberedGenetics.current = { ...policy.parameters };
  }, [policy.id, policy.parameters]);

  const updatePolicy = (id: string, parameters: Record<string, number>) => {
    onChange({ ...draft, controllers: { ...draft.controllers, forager: { id, parameters: { ...parameters } } } });
  };
  const selectPolicy = (id: string) => {
    if (id === policy.id) return;
    if (id === 'forager') updatePolicy(id, {});
    if (id === 'evolved-forager') updatePolicy(id, rememberedEvolved.current);
    if (id === 'heritable-forager') updatePolicy(id, rememberedGenetics.current);
  };
  const updateGenetics = (values: Partial<GeneticsParameters>) => {
    updatePolicy('heritable-forager', { ...policy.parameters, ...values });
  };

  return <section className="forager-policy-control" aria-labelledby={`${inputId}-heading`}>
    <label className="forager-policy-control__heading" id={`${inputId}-heading`} htmlFor={`${inputId}-select`}><Dna size={14} aria-hidden="true"/> FORAGER POLICY</label>
    <select id={`${inputId}-select`} value={policy.id} onChange={event => selectPolicy(event.target.value)}>
      {!POLICIES.some(item => item.id === policy.id) && <option value={policy.id}>Imported policy: {policy.id}</option>}
      {POLICIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
    </select>
    {policy.id === 'heritable-forager' ? <>
      <p className="forager-policy-control__description">Each forager inherits its own genome. Food, energy and survival determine reproduction.</p>
      <div className="forager-policy-control__ranges">
        {GENETICS_CONTROLS.map(control => <label className="forager-policy-control__range" key={control.key}>
          <span>{control.label}<output>{policy.parameters[control.key].toFixed(2)}</output></span>
          <input type="range" min={0} max={control.max} step={0.01} value={policy.parameters[control.key]} aria-label={control.label} aria-describedby={`${inputId}-${control.key}-help`} onChange={event => updateGenetics({ [control.key]: Number(event.target.value) })}/>
          <small id={`${inputId}-${control.key}-help`}>{control.help}</small>
        </label>)}
      </div>
      <div className="forager-policy-control__actions">
        <button type="button" onClick={() => updateGenetics({ mutationRate: 0 })}>Disable mutation</button>
        <button type="button" onClick={() => updateGenetics({ founderSpread: 0, mutationRate: 0 })}>Isogenic control</button>
        <button type="button" onClick={() => updatePolicy('heritable-forager', { ...DEFAULT_GENETICS_PARAMETERS })}>Restore genetics defaults</button>
      </div>
      <p className="forager-policy-control__description">With mutation disabled, existing founder differences can still affect survival. Isogenic control starts every forager with the same genome.</p>
    </> : <p className="forager-policy-control__description">{policy.id === 'forager'
      ? 'The original fixed rules for food seeking and threat avoidance.'
      : policy.id === 'evolved-forager'
        ? 'All foragers share eight fixed parameters. Imported optimized values are preserved when switching policies.'
        : 'This imported controller is retained until you select another policy.'}</p>}
    <p className="forager-policy-control__restart">Draft only. Use Apply &amp; restart to run these settings.</p>
  </section>;
}
