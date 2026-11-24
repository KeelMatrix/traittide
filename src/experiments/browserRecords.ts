function storageError(reason: unknown, noun: string) {
  if (reason instanceof Error && reason.name === 'Error') return reason;
  const quota = reason instanceof DOMException && reason.name === 'QuotaExceededError';
  return new Error(quota ?  `Browser quota exceeded. Export your ${noun} or free space and save again.`
    : `Browser storage unavailable. Export your ${noun} to keep a copy.`);
}
function database(name: string, table: string, noun: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let abandoned = false;
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(table, { keyPath: 'id' });
    request.onerror = () => reject(storageError(request.error, noun));
    request.onblocked = () => {
      abandoned = true;
      reject(new Error('Close other TraitTide tabs, then try opening local storage again.'));
    };
    request.onsuccess = () => {
      if (abandoned) request.result.close();
      else resolve(request.result);
    };
  });
}

// The compare, size check and write share one readwrite transaction across tabs.
// Resolving on complete also catches quota errors raised after put succeeds.
export async function recordTransaction<T>(name: string, table: string, noun: string, mode: IDBTransactionMode, work: (store: IDBObjectStore, done: (value: T) => void, fail: (err: unknown) => void) => void): Promise<T> {
  let db: IDBDatabase;
  try { db = await database(name, table, noun); } catch (error) { throw storageError(error, noun); }
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(table, mode);
      let result: T, failure: unknown;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(storageError(failure ?? tx.error, noun));
      const fail = (err: unknown) => { failure = err; tx.abort(); };
      try { work(tx.objectStore(table), value => { result = value; }, fail); }
      catch (err) { fail(err); }
    });
  } finally { db.close(); }
}
