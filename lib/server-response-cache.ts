type CacheEntry<T> = {
    expiresAt: number;
    value: T;
};

export type MemoryResponseCache<T> = {
    entries: Map<string, CacheEntry<T>>;
    inFlight: Map<string, Promise<T>>;
};

const DEFAULT_MAX_ENTRIES = 200;

export function createMemoryResponseCache<T>(): MemoryResponseCache<T> {
    return {
        entries: new Map(),
        inFlight: new Map(),
    };
}

function pruneExpiredEntries<T>(cache: MemoryResponseCache<T>, now: number) {
    for (const [key, entry] of cache.entries.entries()) {
        if (entry.expiresAt <= now) {
            cache.entries.delete(key);
        }
    }
}

function trimCacheIfNeeded<T>(cache: MemoryResponseCache<T>, maxEntries = DEFAULT_MAX_ENTRIES) {
    if (cache.entries.size <= maxEntries) {
        return;
    }

    const keysToDelete = [...cache.entries.entries()]
        .sort((left, right) => left[1].expiresAt - right[1].expiresAt)
        .slice(0, cache.entries.size - maxEntries)
        .map(([key]) => key);

    for (const key of keysToDelete) {
        cache.entries.delete(key);
    }
}

export async function withMemoryResponseCache<T>(
    cache: MemoryResponseCache<T>,
    key: string,
    ttlMs: number,
    loader: () => Promise<T>
): Promise<T> {
    const now = Date.now();
    pruneExpiredEntries(cache, now);

    const cached = cache.entries.get(key);
    if (cached && cached.expiresAt > now) {
        return cached.value;
    }

    if (cached) {
        cache.entries.delete(key);
    }

    const existingRequest = cache.inFlight.get(key);
    if (existingRequest) {
        return existingRequest;
    }

    const request = loader()
        .then((value) => {
            cache.entries.set(key, {
                expiresAt: Date.now() + ttlMs,
                value,
            });
            trimCacheIfNeeded(cache);
            return value;
        })
        .finally(() => {
            cache.inFlight.delete(key);
        });

    cache.inFlight.set(key, request);
    return request;
}

export function clearMemoryResponseCache<T>(cache: MemoryResponseCache<T>) {
    cache.entries.clear();
    cache.inFlight.clear();
}
