import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { ChallengeSession, MAX_CHALLENGE_BYTES, MAX_CHALLENGE_COMMANDS, parseChallengeFile, verifyChallenge } from '../src/challenges/Challenge';
import { curatedAlternative, curatedShortfall, curatedSolution, type PlannedIntervention } from '../src/challenges/curatedSolutions';
import { createScenario, CURATED_SCENARIOS, scenarioCard } from '../src/challenges/scenarios';
import { readBoundedFile } from './boundedFile';

const help = `TraitTide rescue challenges

  list
  definition --scenario KEY [--variant-seed N]
  validate --input FILE
  run (--scenario KEY [--variant-seed N] | --input FILE) [--ticks N] [--plan FILE | --solution | --alternative | --shortfall] [--abandon]
  verify --input FILE

Every command writes JSON to stdout. Use --output NEWFILE to keep a copy.
Run accepts a frozen definition or a verified unfinished attempt. It advances
at most N additional ticks (default: remaining deadline). Plans are arrays of
{ "elapsed": 0, "action": { "tool": "plant", "cells": [181] } }. Entries use
attempt-relative ticks, in execution order. Cells are zero-based row-major IDs.
--solution, --alternative and --shortfall run recorded curated plans. --abandon
ends an active attempt after the requested ticks (zero by default).
Verify returns original and recomputed evidence. Exit 2 means a replay mismatch.
`;

function integer(value: string, max: number, name: string) {
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number > max) throw new Error(name + ' must be a whole number from 0 to ' + max + '.');
  return number;
}

async function planFromFile(path: string): Promise<PlannedIntervention[]> {
  const data: unknown = JSON.parse(await readBoundedFile(path, 128 * 1024, 'Plan', '128 KiB'));
  if (!Array.isArray(data) || data.length > MAX_CHALLENGE_COMMANDS) throw new Error('A plan must contain at most ' + MAX_CHALLENGE_COMMANDS + ' interventions.');
  let previous = 0;
  return data.map(row => {
    if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).length !== 2 ||
        !Object.hasOwn(row, 'action') || !Object.hasOwn(row, 'elapsed') || !Number.isSafeInteger(row.elapsed) || row.elapsed < previous || row.elapsed > 3600) {
      throw new Error('Each plan entry needs an action and an ordered relative tick from 0 to 3600.');
    }
    previous = row.elapsed;
    return { elapsed: row.elapsed, action: row.action };
  });
}

async function main() {
  const { positionals, values, tokens } = parseArgs({ allowPositionals: true, tokens: true, options: {
    scenario: { type: 'string' }, 'variant-seed': { type: 'string' }, ticks: { type: 'string' }, input: { type: 'string' },
    output: { type: 'string' }, plan: { type: 'string' }, solution: { type: 'boolean' }, alternative: { type: 'boolean' }, shortfall: { type: 'boolean' },
    abandon: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) { process.stdout.write(help); return; }
  const options = tokens.flatMap(t => t.kind === 'option' ? [t.name] : []);
  if (new Set(options).size !== options.length) throw new Error('Provide each option only once.');
  const command = positionals[0];
  const allowed: Record<string, string[]> = { list: [], definition: ['scenario','variant-seed'], validate: ['input'],
    run: ['scenario','variant-seed','input','plan','ticks','solution','alternative','shortfall','abandon'], verify: ['input'] };
  if (positionals.length !== 1 || !Object.hasOwn(allowed,command)) throw new Error('Choose list, definition, validate, run or verify. See --help.');
  if (options.some(o => o !== 'output' && !allowed[command].includes(o))) throw new Error('Unsupported option for ' + command + '.');
  for (const value of Object.values(values)) if (typeof value === 'string' && !value.trim()) throw new Error('Option values cannot be empty.');
  if (values['variant-seed'] !== undefined && !values.scenario) throw new Error('--variant-seed requires --scenario.');
  const recorded = values.solution ? curatedSolution : values.alternative ? curatedAlternative : values.shortfall ? curatedShortfall : undefined;
  if ([values.solution, values.alternative, values.shortfall, values.plan].filter(Boolean).length > 1) throw new Error('Choose only one intervention plan.');
  if (recorded && (!values.scenario || values['variant-seed'] !== undefined)) throw new Error('Recorded plans require an unchanged curated scenario.');
  if (command === 'run' && Boolean(values.scenario) === Boolean(values.input)) throw new Error('Choose exactly one of --scenario and --input.');
  if (command === 'definition' && !values.scenario) throw new Error('Definition requires --scenario.');
  if ((command === 'validate' || command === 'verify') && !values.input) throw new Error(command + ' requires --input.');

  const card = values.scenario ? scenarioCard(values.scenario) : undefined;
  const seed = values['variant-seed'] === undefined ? undefined : integer(values['variant-seed'], 0xffff_ffff, 'Variant seed');
  const source = values.input ? await readBoundedFile(values.input, MAX_CHALLENGE_BYTES, 'Challenge', '12 MiB') : undefined;
  let output: unknown;
  if (command === 'list') output = CURATED_SCENARIOS;
  else if (command === 'verify') {
    const verification = verifyChallenge(JSON.parse(source!));
    output = verification;
    if (!verification.matched) process.exitCode = 2;
  } else {
    const file = card ? createScenario(card.key, seed) : parseChallengeFile(source!);
    if (command === 'definition') output = file;
    else if (command === 'validate') output = { validStructure: true, format: file.format, version: file.version,
      definitionId: file.format === 'traittide-challenge' ? file.id : file.definition.id };
    else {
      if (file.format === 'traittide-challenge-result') throw new Error('This attempt has ended. Start a new attempt from its definition.');
      const session = file.format === 'traittide-challenge' ? new ChallengeSession(file, randomUUID()) : ChallengeSession.resume(file);
      const start = session.progress().elapsed;
      const remaining = session.definition.duration - start;
      const ticks = values.ticks === undefined ? (values.abandon ? 0 : remaining) : integer(values.ticks, remaining, '--ticks');
      const end = start + ticks;
      let plan: PlannedIntervention[] = [];
      if (values.plan) plan = await planFromFile(values.plan);
      if (recorded) plan = recorded(card!.key);
      for (const row of plan) {
        if (row.elapsed < start || row.elapsed > end) throw new Error('Plan entry outside the requested run interval.');
        session.step(row.elapsed - session.progress().elapsed);
        session.intervene(row.action);
      }
      session.step(end - session.progress().elapsed);
      if (values.abandon) session.abandon();
      output = session.evidence();
    }
  }
  const json = JSON.stringify(output) + '\n';
  if (command === 'run' && Buffer.byteLength(json) > MAX_CHALLENGE_BYTES) throw new Error('Result exceeds the 12 MiB portable evidence limit.');
  if (values.output) {
    await mkdir(dirname(resolve(values.output)), { recursive: true });
    await writeFile(values.output, json, { encoding: 'utf8', flag: 'wx' });
  } else process.stdout.write(json);
}
main().catch((error: unknown) => {
  process.stderr.write('TraitTide challenge: ' + (error instanceof Error ? error.message : String(error)) + '\n');
  process.exitCode = 1;
});
