/**
 * Rate limiting utility using in-memory store.
 *
 * NOTE FOR PRODUCTION: This in-memory limiter resets on every serverless cold
 * start (Vercel, AWS Lambda, etc.). For persistent rate limiting across
 * instances, replace with a Redis-backed solution such as @upstash/ratelimit.
 * See: https://github.com/upstash/ratelimit
 */

interface RateLimitEntry {
    count: number;
    resetAt: number;
}

class RateLimiter {
    private store: Map<string, RateLimitEntry> = new Map();
    private cleanupTimer: ReturnType<typeof setInterval> | null = null;

    constructor() {
        // Only schedule cleanup in a Node.js server environment (not in browser bundles)
        if (typeof window === "undefined" && typeof setInterval !== "undefined") {
            this.cleanupTimer = setInterval(() => this.cleanup(), 5 * 60 * 1000);
            // Allow the process to exit even if this interval is still active
            if (this.cleanupTimer && typeof this.cleanupTimer === "object" && "unref" in this.cleanupTimer) {
                (this.cleanupTimer as NodeJS.Timeout).unref();
            }
        }
    }

    /**
     * Check if a request should be rate limited.
     * @param identifier - Unique key (IP address, user ID, etc.)
     * @param limit - Maximum requests allowed in the window
     * @param windowMs - Window size in milliseconds
     * @returns true if rate limit exceeded, false otherwise
     */
    isRateLimited(identifier: string, limit = 100, windowMs = 60_000): boolean {
        const now = Date.now();
        const entry = this.store.get(identifier);

        if (!entry || now > entry.resetAt) {
            this.store.set(identifier, { count: 1, resetAt: now + windowMs });
            return false;
        }

        entry.count++;
        return entry.count > limit;
    }

    /**
     * Get remaining allowed requests for an identifier.
     */
    getRemaining(identifier: string, limit = 100): number {
        const entry = this.store.get(identifier);
        if (!entry || Date.now() > entry.resetAt) return limit;
        return Math.max(0, limit - entry.count);
    }

    /**
     * Reset rate limit for an identifier.
     */
    reset(identifier: string): void {
        this.store.delete(identifier);
    }

    /**
     * Remove all expired entries to prevent unbounded memory growth.
     */
    cleanup(): void {
        const now = Date.now();
        for (const [key, entry] of this.store.entries()) {
            if (now > entry.resetAt) this.store.delete(key);
        }
    }

    /**
     * Destroy the cleanup interval (useful in tests).
     */
    destroy(): void {
        if (this.cleanupTimer !== null) {
            clearInterval(this.cleanupTimer);
            this.cleanupTimer = null;
        }
    }
}

// Singleton instance
export const rateLimiter = new RateLimiter();
