// For sound files of your own dropped on the pads: evening out how loud they are,
// and keeping them in this browser between visits. Nothing is sent anywhere.

// A little cupboard in the browser (IndexedDB). If the browser will not give
// us one, things are kept until the page is closed instead.
export class Shelf {
  constructor(name = 'loudmouth') {
    this.spare = new Map();
    this.db = new Promise((resolve) => {
      try {
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('things');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async run(mode, work) {
    const db = await this.db;
    if (!db) return undefined;
    return new Promise((resolve) => {
      try {
        const request = work(db.transaction('things', mode).objectStore('things'));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }

  async put(key, value) {
    this.spare.set(key, value);
    await this.run('readwrite', (store) => store.put(value, key));
  }

  async remove(key) {
    this.spare.delete(key);
    await this.run('readwrite', (store) => store.delete(key));
  }

  // Everything whose key starts with `prefix`, as [key, value] pairs.
  async all(prefix) {
    const keys = await this.run('readonly', (store) => store.getAllKeys());
    const values = await this.run('readonly', (store) => store.getAll());
    const pairs = keys && values ? keys.map((k, i) => [k, values[i]]) : [...this.spare];
    return pairs.filter(([k]) => String(k).startsWith(prefix));
  }
}

// Set how loud a take is: `loud` is the level of its loudest third of a
// second, which is roughly how loud it seems. Never so much that it clips.
export function level(x, rate, loud = 0.11) {
  const span = Math.min(x.length, Math.round(rate * 0.3));
  let sum = 0;
  let most = 0;
  let peak = 0;
  for (let i = 0; i < x.length; i++) {
    sum += x[i] * x[i];
    if (i >= span) sum -= x[i - span] * x[i - span];
    most = Math.max(most, sum);
    peak = Math.max(peak, Math.abs(x[i]));
  }
  if (!peak) return x;
  const gain = Math.min(0.95 / peak, loud / Math.sqrt(most / span));
  return x.map((v) => v * gain);
}
