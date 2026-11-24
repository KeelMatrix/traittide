import { recordTransaction } from '../experiments/browserRecords';

export const RESCUE_DB = 'traittide-rescue-v1';
export const RESCUE_TABLE = 'records';

export interface ReturningRescue { id: string; title: string; objective: string; remaining: number }

/** An empty landing page only needs an indexed key lookup, never a challenge runner. */
export async function listUnfinishedRescues(): Promise<ReturningRescue[]> {
  const hasAttempts = await recordTransaction<boolean>(RESCUE_DB, RESCUE_TABLE, 'attempt', 'readonly', (store,done) => {
    const query = store.getKey(IDBKeyRange.bound('attempt/', 'attempt/\uffff'));
    query.onsuccess = () => done(query.result !== undefined);
  });
  if (!hasAttempts) return [];
  const { listShelf } = await import('./library');
  const cards = await listShelf();
  return cards.filter(c => c.kind === 'Attempt' && !c.issue).map(({id,title,objective,remaining}) => ({id,title,objective,remaining}));
}
