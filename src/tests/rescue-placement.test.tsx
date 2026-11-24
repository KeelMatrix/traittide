import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ChallengeSession, type ChallengeAction } from '../challenges/Challenge';
import { createScenario } from '../challenges/scenarios';
import { curatedSolution } from '../challenges/curatedSolutions';
import { placementPreview } from '../components/rescuePlacement';
import { measuredValue, objectiveReading, OutcomeComparison, OutcomeFacts } from '../components/RescueOutcome';

it('quotes the entire stroke from the current frame without changing any state or accepting an invalid target',()=>{
  const def=createScenario('open-shore');
  const run=new ChallengeSession(def,'preview');
  const actions: ChallengeAction[]=[
    {tool:'plant',cells:[116]}, // occupied by deep water
    {tool:'crossing',cells:[116,117]},
    {tool:'crossing',cells:[116]},
    {tool:'plant',cells:[116]},
    {tool:'plant',cells:[117]}, // out of credits
    {tool:'introduce',cells:[120],species:'forager'},
  ];
  for(const action of actions) {
    const before=run.evidence(), view=run.snapshot(), copied=structuredClone(view);
    const quote=placementPreview(view,run.terrain,def,before.progress.remaining,before.commands.length)(action);
    expect(run.evidence()).toEqual(before); expect(view).toEqual(copied);
    if(quote.problem) {expect(()=>run.intervene(action)).toThrow(); expect(run.evidence()).toEqual(before);}
    else {run.intervene(action); expect(run.progress().spent-before.progress.spent).toBe(quote.cost);}
  }
  expect(run.evidence().commands.map(c=>c.cost)).toEqual([2,2]);
});

it('explains the measured goals, recorded phase, accepted actions, holds and actual simulation time',()=>{
  const def=createScenario('lean-season'), passive=new ChallengeSession(def,'passive'), active=new ChallengeSession(def,'helped');
  for(const c of curatedSolution('lean-season')) active.intervene(c.action);
  active.step(def.duration); passive.step(def.duration);
  const won=active.evidence(), lost=passive.evidence();
  const outcome=renderToStaticMarkup(<OutcomeFacts definition={def} progress={lost.progress} counters={lost.checkpoint.counters}
    phase={lost.checkpoint.environment.phase} commands={lost.commands}/>);
  expect(outcome).toContain('Starting families still here'); expect(outcome).toContain('Unmet');
  expect(outcome).toContain('0 credits spent'); expect(outcome).toContain('No interventions.');
  expect(outcome).toContain('required season is recovery'); expect(outcome).toContain('12 s of simulated time');
  const comparison=renderToStaticMarkup(<OutcomeComparison definition={def} first={won} second={lost}/>);
  expect(comparison).toContain('Starting families still here'); expect(comparison).toContain('Set food regrowth');
  expect(comparison).toContain('Unmet'); expect(comparison).toContain('Met');
  expect(comparison).not.toContain('Food energy difference');
  const o = {...lost.progress.objectives[0], value:2.99999, min:3, streak:2,holdTicks:3};
  expect(measuredValue(o)).toBe('under 3');
  expect(objectiveReading(def,o).hold).toBe('Held 0.2 s · required 0.3 s.');
});
