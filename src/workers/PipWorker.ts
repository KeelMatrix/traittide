import { pipSites, runPipCase, type PipRun, type PipSite } from '../experiments/PipCase';
import { youngsters } from '../experiments/CloverHollow';

export interface PipOpening { original: PipRun; wild: PipRun; sites: PipSite[] }
export type PipReply = PipOpening | { attempt: PipRun } | { error: string };

const scope = globalThis as unknown as {
  onmessage: (event: MessageEvent<'open' | number>) => void;
  postMessage(reply: PipReply): void;
};

scope.onmessage = ({ data }) => {
  try {
    scope.postMessage(data === 'open'
      ? { original: runPipCase(youngsters[0].site), wild: runPipCase(null), sites: pipSites() }
      : { attempt: runPipCase(data) });
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : 'Could not reproduce the meadow.' });
  }
};
