import db from "@/lib/db";
import { logWarn } from "@/lib/logger";

/**
 * Database-backed rate limiting.
 *
 * The previous implementation used an in-memory Map, which reset on every
 * serverless cold start and was per-instance — so the login brute-force limit
 * was effectively unenforced in production. Counters now live in MongoDB and
 * are shared across every instance.
 *
 * This lives in the Node runtime (API routes), not middleware: middleware runs
 * on the edge, where Prisma cannot connect.
 */

export type RateLimitResult = {
    limited: boolean;
    remaining: number;
    retryAfterSeconds: number;
};

/**
 * Consume one unit against `key`.
 *
 * ponytail: read-then-write rather than a single atomic op, so two requests
 * landing in the same millisecond can both read the pre-increment count and one
 * extra request slips through a burst. That is an acceptable ceiling for
 * throttling login attempts — the window still holds overall. If you ever need
 * exactness, move to a findAndModify with $inc or a Redis INCR.
 */
export async function consumeRateLimit(
    key: string,
    limit: number,
    windowMs: number
): Promise<RateLimitResult> {
    const now = new Date();
    const resetAt = new Date(now.getTime() + windowMs);

    try {
        const existing = await db.rateLimitCounter.findUnique({ where: { key } });

        // No counter yet, or the previous window has expired — start fresh.
        if (!existing || existing.resetAt <= now) {
            await db.rateLimitCounter.upsert({
                where: { key },
                create: { key, count: 1, resetAt },
                update: { count: 1, resetAt },
            });
            return { limited: false, remaining: limit - 1, retryAfterSeconds: 0 };
        }

        const retryAfterSeconds = Math.max(
            1,
            Math.ceil((existing.resetAt.getTime() - now.getTime()) / 1000)
        );

        if (existing.count >= limit) {
            return { limited: true, remaining: 0, retryAfterSeconds };
        }

        const updated = await db.rateLimitCounter.update({
            where: { key },
            data: { count: { increment: 1 } },
        });

        return {
            limited: updated.count > limit,
            remaining: Math.max(0, limit - updated.count),
            retryAfterSeconds,
        };
    } catch (error) {
        // Fail open. A database blip must not lock every user out of login;
        // the event is logged so a sustained failure is visible.
        logWarn("ratelimit.unavailable", {
            key,
            error: error instanceof Error ? error.message : String(error),
        });
        return { limited: false, remaining: limit, retryAfterSeconds: 0 };
    }
}

/**
 * Delete expired counters. Call from a cron/scheduled job if the collection
 * grows; nothing depends on it for correctness since expiry is checked on read.
 */
export async function pruneRateLimitCounters(): Promise<number> {
    const { count } = await db.rateLimitCounter.deleteMany({
        where: { resetAt: { lte: new Date() } },
    });
    return count;
}
