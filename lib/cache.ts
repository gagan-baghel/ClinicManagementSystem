/**
 * In-memory cache with TTL support
 */

interface CacheEntry<T> {
    data: T;
    expiresAt: number;
}

class Cache {
    private store: Map<string, CacheEntry<any>> = new Map();

    /**
     * Set a value in cache with optional TTL (in seconds)
     */
    set<T>(key: string, data: T, ttl: number = 300): void {
        const expiresAt = Date.now() + ttl * 1000;
        this.store.set(key, { data, expiresAt });
    }

    /**
     * Get a value from cache
     */
    get<T>(key: string): T | null {
        const entry = this.store.get(key);

        if (!entry) {
            return null;
        }

        // Check if expired
        if (Date.now() > entry.expiresAt) {
            this.store.delete(key);
            return null;
        }

        return entry.data as T;
    }

    /**
     * Delete a specific key
     */
    delete(key: string): void {
        this.store.delete(key);
    }

    /**
     * Delete all keys matching a pattern
     */
    invalidatePattern(pattern: string): void {
        const regex = new RegExp(pattern);
        for (const key of this.store.keys()) {
            if (regex.test(key)) {
                this.store.delete(key);
            }
        }
    }

    /**
     * Clear all cache
     */
    clear(): void {
        this.store.clear();
    }

    /**
     * Get or set pattern - fetch from cache or execute function and cache result
     */
    async getOrSet<T>(
        key: string,
        fetcher: () => Promise<T>,
        ttl: number = 300
    ): Promise<T> {
        const cached = this.get<T>(key);

        if (cached !== null) {
            return cached;
        }

        const data = await fetcher();
        this.set(key, data, ttl);
        return data;
    }
}

// Export singleton instance
export const cache = new Cache();
