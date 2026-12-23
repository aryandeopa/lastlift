import { withVersion, type TurnRecord } from './record';

const DB = 'last-lift', STORE = 'turns';
let opening: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  return (opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { autoIncrement: true });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

const finished = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

/** Everything stays in this browser. Nothing is ever sent anywhere. */
export async function saveTurn(turn: TurnRecord): Promise<void> {
  const db = await open();
  await finished(db.transaction(STORE, 'readwrite').objectStore(STORE).add(turn));
}

export async function allTurns(): Promise<TurnRecord[]> {
  const db = await open();
  return (await finished<TurnRecord[]>(db.transaction(STORE).objectStore(STORE).getAll())).map(withVersion);
}

export async function deleteTurns(): Promise<void> {
  const db = await open();
  await finished(db.transaction(STORE, 'readwrite').objectStore(STORE).clear());
}
