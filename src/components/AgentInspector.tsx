import { Crosshair, Fingerprint, Focus, X } from 'lucide-react';
import type { Agent, Metrics, Species } from '../engine/types';
import { GENE_DEFINITIONS, genomeToParameters, validateGenome, type EvolvedParameters } from '../evolution/Genome';
import { COLORS, LABELS } from './MetricsDashboard';

function individualParameters(agent: Agent | undefined): EvolvedParameters | null {
  if (!agent?.traits.genome) return null;
  try { return genomeToParameters(validateGenome(agent.traits.genome)); }
  catch { return null; }
}

export function AgentInspector({ agent, selectedId, metrics, onSelect, onFollow, follow, agents }: { agent: Agent | undefined; selectedId: number | null; metrics: Metrics; onSelect(id: number | null): void; onFollow(): void; follow: boolean; agents: Agent[] }) {
  const parameters = individualParameters(agent);
  return <aside className="inspector-column">
    <section className="panel inspector"><div className="panel-heading"><h2><Fingerprint size={16}/> Agent inspector</h2>{selectedId !== null && <button className="icon-button" aria-label="Deselect agent" onClick={() => onSelect(null)}><X size={15}/></button>}</div>
      {agent ? <div className="inspector-body">
        <div className="agent-identity"><div className="agent-avatar" style={{ color: COLORS[agent.species], background: `${COLORS[agent.species]}12` }}><span style={{ transform: `rotate(${agent.angle}rad)` }}>➤</span></div><div><span className="eyebrow">{agent.species}</span><h3>Agent #{String(agent.id).padStart(4, '0')}</h3></div><button className={`icon-button ${follow ? 'active' : ''}`} aria-label="Track selected agent" title="Track agent" onClick={onFollow}><Focus size={17}/></button></div>
        <div className="behavior-tag" style={{ color: COLORS[agent.species] }}><span className="tiny-dot"/>{agent.behavior}<span className="muted">Generation {agent.generation}</span></div>
        <div className="energy-label"><span>Energy reserve</span><strong>{agent.energy.toFixed(1)} <small>/ {agent.traits.maxEnergy}</small></strong></div><div className="meter"><div style={{ width: `${Math.max(0, agent.energy / agent.traits.maxEnergy * 100)}%`, background: COLORS[agent.species] }}/></div>
        <dl className="agent-details"><div><dt>Age</dt><dd>{agent.age.toFixed(1)} s</dd></div><div><dt>Health</dt><dd>{agent.health} / 60</dd></div><div><dt>Controller</dt><dd>{agent.controller}</dd></div><div><dt>Target</dt><dd>{agent.targetId === null ? 'None' : `#${agent.targetId}`}</dd></div><div><dt>Distance</dt><dd>{agent.distance.toFixed(0)} u</dd></div><div><dt>Perception</dt><dd>{agent.traits.perception.toFixed(0)} u</dd></div><div><dt>Parent ID</dt><dd>{agent.parentId === null ? 'Founder' : `#${agent.parentId}`}</dd></div>{agent.lineageId !== undefined && <div><dt>Lineage ID</dt><dd>#{agent.lineageId}</dd></div>}</dl>
        {parameters && <><div className="subheading">INDIVIDUAL GENOME <span>decoded parameters</span></div><dl className="agent-details">{GENE_DEFINITIONS.map(gene => <div key={gene.name}><dt title={gene.description}>{gene.name.replace(/([A-Z])/g, ' $1')}</dt><dd>{parameters[gene.name].toFixed(3)}<br/><small>{gene.unit}</small></dd></div>)}</dl></>}
        <div className="subheading">LOCAL OBSERVATION <span>last decision</span></div><div className="perception-counts"><div><strong>{agent.perceived.food}</strong><span>food</span></div><div><strong>{agent.perceived.allies}</strong><span>allies</span></div><div><strong>{agent.perceived.threats}</strong><span>threats</span></div></div>
        <div className="subheading">WORKING MEMORY</div><p className="memory-text">{agent.memory.food ? `Food #${agent.memory.food.id} at (${agent.memory.food.x.toFixed(0)}, ${agent.memory.food.y.toFixed(0)}), seen tick ${agent.memory.food.seenTick}.` : 'No food location remembered.'}</p>
        <div className="subheading">RECENT BEHAVIOR</div><ul className="activity-list">{agent.recentActions.slice(-4).reverse().map((action, i) => <li key={`${action}-${i}`}>{action}</li>)}</ul>
      </div> : <div className="inspector-empty"><div className="empty-orbit"><Crosshair size={28}/><i/><i/></div><h3>{selectedId !== null ? 'Life, observed.' : 'Meet the inhabitants.'}</h3><p>{selectedId !== null ? 'This agent is no longer alive. Select another to follow its story.' : 'Every agent has a story. Select one in the world to explore its decisions, energy, and memory.'}</p><button className="secondary small" disabled={!agents.length} onClick={() => onSelect(agents.find(a => a.species === 'forager')?.id ?? agents[0]?.id ?? null)}><Crosshair size={14}/> Inspect an agent</button><div className="hint-note">Fixed policies. Emergent outcomes.</div></div>}
    </section>
    <section className="panel species-panel"><div className="panel-heading"><h2>Population mix</h2><span className="muted">{metrics.population}</span></div><div className="species-stack">{(Object.keys(COLORS) as Species[]).map(s => <span key={s} style={{ background: COLORS[s], width: `${metrics.population ? metrics.species[s] / metrics.population * 100 : 0}%` }}/>)}</div><div className="species-list">{(Object.keys(COLORS) as Species[]).map(s => <button key={s} onClick={() => onSelect(agents.find(a => a.species === s)?.id ?? null)} title={`Inspect first living ${s}`} disabled={!metrics.species[s]}><span className="species-dot" style={{ background: COLORS[s] }}/><span>{LABELS[s]}</span><strong>{metrics.species[s]}</strong><small>{metrics.population ? Math.round(metrics.species[s] / metrics.population * 100) : 0}%</small></button>)}</div></section>
    <div className="field-note"><span>FIELD NOTE 001</span><p>Complex patterns begin with simple local decisions.</p><small>Policies are programmed. Population dynamics come from interactions.</small></div>
  </aside>;
}
