type Listener = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void;

export function installChromeStorageMock() {
  const stores: { sync: Record<string, unknown>; session: Record<string, unknown> } = { sync: {}, session: {} };
  const listeners: Listener[] = [];
  const make = (areaName: "sync" | "session") => ({
    get: (keys: string | string[] | null, cb?: (items: Record<string, unknown>) => void) => {
      const keyList = keys === null ? Object.keys(stores[areaName]) : Array.isArray(keys) ? keys : [keys];
      const out: Record<string, unknown> = {};
      for (const k of keyList) if (k in stores[areaName]) out[k] = stores[areaName][k];
      cb?.(out);
      return Promise.resolve(out);
    },
    set: (items: Record<string, unknown>, cb?: () => void) => {
      const changes: Record<string, chrome.storage.StorageChange> = {};
      for (const [k, v] of Object.entries(items)) {
        changes[k] = { oldValue: stores[areaName][k], newValue: v };
        stores[areaName][k] = v;
      }
      listeners.forEach((l) => l(changes, areaName));
      cb?.();
      return Promise.resolve();
    },
    remove: (keys: string | string[], cb?: () => void) => {
      const keyList = Array.isArray(keys) ? keys : [keys];
      const changes: Record<string, chrome.storage.StorageChange> = {};
      for (const k of keyList) {
        changes[k] = { oldValue: stores[areaName][k], newValue: undefined };
        delete stores[areaName][k];
      }
      listeners.forEach((l) => l(changes, areaName));
      cb?.();
      return Promise.resolve();
    },
  });
  (globalThis as any).chrome = {
    storage: {
      sync: make("sync"),
      session: make("session"),
      onChanged: { addListener: (l: Listener) => listeners.push(l) },
    },
  };
  return { stores, reset: () => { stores.sync = {}; stores.session = {}; listeners.length = 0; } };
}
