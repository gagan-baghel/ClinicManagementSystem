import { createHash, randomBytes } from "crypto";
import db from "@/lib/db";
import { withoutTenantScope } from "@/lib/tenant-context";

/**
 * Password reset tokens.
 *
 * No mail transport is configured in this project, so reset is admin-initiated:
 * an admin generates a single-use link and hands it to the staff member. Adding
 * self-service ("forgot password") only needs a mailer plus a route that looks
 * the user up by email — the token machinery here is already the hard part.
 *
 * Only the SHA-256 hash of a token is persisted, so read access to the database
 * does not yield a usable reset link.
 */

const TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

export function hashResetToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
}

export type IssuedResetToken = {
    token: string;
    expiresAt: Date;
};

/** Issue a fresh token, invalidating any outstanding ones for that user. */
export async function issueResetToken(userId: string): Promise<IssuedResetToken> {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);

    // PasswordResetToken is not tenant-scoped (it is looked up by hash before
    // the user is known), so these writes are explicitly unscoped.
    await withoutTenantScope(async () => {
        await db.passwordResetToken.deleteMany({ where: { userId, usedAt: null } });
        await db.passwordResetToken.create({
            data: { tokenHash: hashResetToken(token), userId, expiresAt },
        });
    });

    return { token, expiresAt };
}

export type ResetTokenLookup =
    | { valid: true; userId: string; tokenId: string }
    | { valid: false };

/** Validate a token without consuming it. */
export async function findValidResetToken(token: string): Promise<ResetTokenLookup> {
    if (!token) return { valid: false };

    const record = await withoutTenantScope(() =>
        db.passwordResetToken.findUnique({
            where: { tokenHash: hashResetToken(token) },
        })
    );

    if (!record || record.usedAt || record.expiresAt <= new Date()) {
        return { valid: false };
    }

    return { valid: true, userId: record.userId, tokenId: record.id };
}

/** Mark a token spent so it cannot be replayed. */
export async function consumeResetToken(tokenId: string): Promise<void> {
    await withoutTenantScope(() =>
        db.passwordResetToken.update({
            where: { id: tokenId },
            data: { usedAt: new Date() },
        })
    );
}
