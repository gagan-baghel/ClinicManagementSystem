/**
 * Rate limiting utility using in-memory store
 */

interface RateLimitEntry {
    count: number;
    resetAt: number;
}

class RateLimiter {
    private store: Map<string, RateLimitEntry> = new Map();

    /**
     * Check if a request should be rate limited
     * @param identifier - Unique identifier (IP address, user ID, etc.)
     * @param limit - Maximum number of requests allowed
     * @param windowMs - Time window in milliseconds
     * @returns true if rate limit exceeded, false otherwise
     */
    isRateLimited(
        identifier: string,
        limit: number = 100,
        windowMs: number = 60000 // 1 minute default
    ): boolean {
        const now = Date.now();
        const entry = this.store.get(identifier);

        // No entry or expired window - allow request
        if (!entry || now > entry.resetAt) {
            this.store.set(identifier, {
                count: 1,
                resetAt: now + windowMs,
            });
            return false;
        }

        // Increment count
        entry.count++;

        // Check if limit exceeded
        if (entry.count > limit) {
            return true;
        }

        return false;
    }

    /**
     * Get remaining requests for an identifier
     */
    getRemaining(identifier: string, limit: number = 100): number {
        const entry = this.store.get(identifier);

        if (!entry || Date.now() > entry.resetAt) {
            return limit;
        }

        return Math.max(0, limit - entry.count);
    }

    /**
     * Reset rate limit for an identifier
     */
    reset(identifier: string): void {
        this.store.delete(identifier);
    }

    /**
     * Clear all rate limit data
     */
    clear(): void {
        this.store.clear();
    }

    /**
     * Clean up expired entries (should be called periodically)
     */
    cleanup(): void {
        const now = Date.now();
        for (const [key, entry] of this.store.entries()) {
            if (now > entry.resetAt) {
                this.store.delete(key);
            }
        }
    }
}

// Export singleton instance
export const rateLimiter = new RateLimiter();

// Clean up expired entries every 5 minutes
if (typeof window === 'undefined') {
    setInterval(() => {
        rateLimiter.cleanup();
    }, 5 * 60 * 1000);
}
