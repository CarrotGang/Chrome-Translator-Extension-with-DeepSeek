const CACHE_KEY = "translationCache";
const MAX_CACHE_ENTRIES = 300;

interface CacheEnvelope<T> {
  value: T;
  createdAt: number;
}

type CacheStore = Record<string, CacheEnvelope<unknown>>;

export function hashText(input: string): string {
  let hash = 0x811c9dc5;

  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }

  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function cacheKey(kind: string, targetLanguage: string, text: string): string {
  return `${kind}:${targetLanguage}:${hashText(text)}`;
}

async function readStore(): Promise<CacheStore> {
  const result = await chrome.storage.local.get(CACHE_KEY);
  return (result[CACHE_KEY] ?? {}) as CacheStore;
}

export async function getCachedValue<T>(key: string): Promise<T | undefined> {
  const store = await readStore();
  return store[key]?.value as T | undefined;
}

export async function setCachedValue<T>(key: string, value: T): Promise<void> {
  const store = await readStore();
  store[key] = {
    value,
    createdAt: Date.now()
  };

  const entries = Object.entries(store).sort(
    (a, b) => b[1].createdAt - a[1].createdAt
  );
  const pruned = Object.fromEntries(entries.slice(0, MAX_CACHE_ENTRIES));

  await chrome.storage.local.set({ [CACHE_KEY]: pruned });
}
