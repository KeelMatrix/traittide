import { secondsText } from '../challenges/duration';
import type { ChallengeCommand, ChallengeDefinition, ChallengeEvidence, ChallengeProgress, ChallengeTool, ObjectiveProgress } from '../challenges/Challenge';
import { metricNames } from '../challenges/labels';
export { metricNames } from '../challenges/labels';
import type { Counters } from '../engine/types';

export const numberText = (n: number) => n.toLocaleString('en', { maximumFractionDigits: 2 });
export const toolNames: Record<ChallengeTool, string> = {
  plant: 'Plant food', 'remove-plant': 'Remove plants', sanctuary: 'Mark sanctuary', 'erase-sanctuary': 'Erase sanctuary',
  crossing: 'Make water shallow', ground: 'Paint dry ground', water: 'Paint deep water', rock: 'Place rock',
  'remove-rock': 'Remove rock', introduce: 'Introduce creature', regeneration: 'Set food regrowth',
};
export const simulatedTime = (ticks:number, def:ChallengeDefinition) => secondsText(ticks,def.start.config.simulation.fixedDeltaTime)+' s';

export function measuredValue(o: ObjectiveProgress) {
  if (o.value < o.min && numberText(o.value) === numberText(o.min)) return 'under '+numberText(o.min);
  return numberText(o.value);
}
export function objectiveReading(def: ChallengeDefinition, o: ObjectiveProgress) {
  const counts = { population:['living','living'], prey:['living','living'], originalFamilies:['family','families'], livingFamilies:['family','families'],
    foodSites:['patch','patches'], speciesDiversity:['species','species'], births:['birth','births'], foodEnergy:['food unit','food units'],
    restoredCrossings:['cell','cells'], crossings:['cell','cells'], sanctuaryCells:['cell','cells'] };
  const count = measuredValue(o)+' '+counts[o.metric][o.value===1?0:1]+' · minimum '+numberText(o.min);
  const hold = o.holdTicks > 0 ? 'Held '+simulatedTime(o.streak,def)+' · required '+simulatedTime(o.holdTicks,def)+'.' : '';
  return { title: metricNames[o.metric], count, hold, met: o.satisfied };
}

function interventionSummary(commands: readonly ChallengeCommand[]) {
  if (!commands.length) return 'No interventions.';
  const uses = new Map<ChallengeTool,number>();
  for (const {action} of commands) uses.set(action.tool,(uses.get(action.tool) ?? 0) + (action.tool === 'regeneration' ? 1 : action.cells.length));
  return [...uses].map(([tool,n]) => toolNames[tool]+' × '+n).join(' · ');
}
function nextChoice(def: ChallengeDefinition, progress: ChallengeProgress, commands: readonly ChallengeCommand[], phase:string) {
  const missed = progress.objectives.find(o=>!o.satisfied);
  if (!missed) {
    if (def.requiredPhase !== 'any' && phase !== def.requiredPhase) return 'Check when '+def.requiredPhase+' is required before retrying.';
    return progress.status === 'succeeded' ? 'Compare this result with another attempt from the same starting world.' : null;
  }
  if (missed.value >= missed.min && missed.holdTicks > missed.streak) return 'On a retry, try reaching this level sooner to allow the full interval.';
  if (missed.metric === 'restoredCrossings' && def.costs.crossing) return 'On a retry, inspect the starting water before choosing cells to make shallow.';
  if (missed.metric === 'originalFamilies') return 'On a retry, inspect where the starting families can feed as the world runs.';
  if (missed.metric === 'births' && def.costs.plant) return 'On a retry, try a food patch close to the creatures and watch for births.';
  if (def.costs.plant && ['population','prey','foodEnergy','foodSites'].includes(missed.metric)) {
    return commands.some(c=>c.action.tool === 'plant') ? 'On a retry, try a different planting site and compare what the creatures eat.' : 'On a retry, try planting where the creatures can feed.';
  }
  return 'On a retry, watch '+metricNames[missed.metric].toLowerCase()+' as the world runs.';
}

export function OutcomeFacts({definition:def,progress,phase,commands,counters}: {
  definition:ChallengeDefinition; progress:ChallengeProgress; phase:string; commands:readonly ChallengeCommand[]; counters:Counters;
}) {
  const start = def.start.counters;
  const next = nextChoice(def,progress,commands,phase);
  const feeding = counters.feedingEvents-start.feedingEvents;
  const starvation = counters.starvation-start.starvation;
  return <div className="rescue-result-facts">
    <ul className="rescue-result-goals">{progress.objectives.map(o=>{
      const reading = objectiveReading(def,o);
      return <li key={o.metric}><strong>{reading.title}</strong><span>{reading.met ? 'Met' : 'Unmet'} · {reading.count}</span>
        {reading.hold && <small>{reading.hold}</small>}</li>;
    })}</ul>
    {def.requiredPhase !== 'any' && <p>The required season is {def.requiredPhase}. The recorded season is {phase}.</p>}
    <p><b>{progress.spent} credits spent · {progress.remaining} left.</b> {interventionSummary(commands)}</p>
    <p>{simulatedTime(progress.elapsed,def)} of simulated time. {progress.measurements.population} living creatures.
      {' '+numberText(counters.foodConsumed-start.foodConsumed)+' food eaten across '+feeding+' feeding '+(feeding===1?'event':'events')+'.'}
      {starvation > 0 && ' Deaths from starvation: '+starvation+'.'}</p>
    {progress.status === 'abandoned' && <p>You ended this attempt before completion.</p>}
    {next && progress.status !== 'active' && <p className="rescue-next-choice">{next}</p>}
  </div>;
}

export function OutcomeComparison({definition:def,first,second}: { definition:ChallengeDefinition; first:ChallengeEvidence; second:ChallengeEvidence }) {
  const columns = [first,second];
  const rows: [string,string[]][] = [
    ['Outcome',columns.map(f=>f.progress.status)],
    ...def.objectives.map((goal):[string,string[]] => [metricNames[goal.metric],columns.map(f=>{
      const o = f.progress.objectives.find(o=>o.metric === goal.metric)!;
      const reading = objectiveReading(def,o);
      return (reading.met ? 'Met' : 'Unmet')+' · '+reading.count+(reading.hold ? '. '+reading.hold : '');
    })]),
    ['Credits spent / left',columns.map(f=>f.progress.spent+' / '+f.progress.remaining)],
    ['Time in world',columns.map(f=>simulatedTime(f.progress.elapsed,def))],
    ['Interventions',columns.map(f=>interventionSummary(f.commands))],
  ];
  if (def.requiredPhase !== 'any') rows.push(['Required season ('+def.requiredPhase+')',columns.map(f=>f.checkpoint.environment.phase)]);
  return <div className="rescue-comparison"><p>Both attempts used the same starting world and rules.</p><table>
    <caption>Results side by side</caption><thead><tr><th scope="col">Measure</th><th scope="col">This attempt</th><th scope="col">Other attempt</th></tr></thead>
    <tbody>{rows.map(([label,values])=><tr key={label}><th scope="row">{label}</th>{values.map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody>
  </table></div>;
}
