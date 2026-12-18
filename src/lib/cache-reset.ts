// Central registry for clearing in-memory and localStorage caches on logout.

type CacheResetter = () => void;

const resetters = new Set<CacheResetter>();

export function registerCacheResetter(fn: CacheResetter): void {
  resetters.add(fn);
}

export function clearAllStoreCaches(): void {
  resetters.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore individual reset errors
    }
  });
}
