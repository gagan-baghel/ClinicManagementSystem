/**
 * Self-check: API error responses must never leak internal detail.
 *
 *   npm run check:errors
 *
 * Prisma phrases failures as "Invalid `prisma.user.findUnique()` invocation:"
 * and embeds the database host. The classifier in lib/route-error.ts matches on
 * substrings like "Invalid", so an unguarded infrastructure error was being
 * echoed verbatim to unauthenticated callers on /api/auth/login and
 * /api/auth/password-reset/confirm. These assertions lock that shut.
 */
import assert from "node:assert/strict";
import { respondToRouteError } from "../lib/route-error";

const checks: Array<[string, () => Promise<void>]> = [];
function check(name: string, fn: () => Promise<void>) {
    checks.push([name, fn]);
}

async function respond(error: unknown) {
    const response = respondToRouteError(error, {
        context: "test",
        fallbackMessage: "Something went wrong",
    });
    return { status: response.status, body: await response.json() };
}

/** A realistic Prisma connection failure, host and all. */
function prismaConnectionError() {
    const error: any = new Error(
        "\nInvalid `prisma.user.findUnique()` invocation:\n\n\n" +
        "Error in connector: Error creating a database connection. " +
        '(Kind: An error occurred during DNS resolution: no record found for Query ' +
        '{ name: Name("_mongodb._tcp.cluster0secret.abc123.mongodb.net."), query_type: SRV })'
    );
    error.name = "PrismaClientKnownRequestError";
    return error;
}

const SECRETS = ["mongodb.net", "prisma.", "connector", "DNS", "cluster0secret"];

check("connection failures do not leak the database host", async () => {
    const { status, body } = await respond(prismaConnectionError());
    assert.equal(status, 503, "infrastructure failure should be 503, not a 400");
    for (const secret of SECRETS) {
        assert.equal(
            String(body.error).includes(secret),
            false,
            `response leaked "${secret}": ${body.error}`
        );
    }
});

check("initialization errors are not leaked either", async () => {
    const error: any = new Error("Can't reach database server at cluster0secret.mongodb.net:27017");
    error.name = "PrismaClientInitializationError";
    const { status, body } = await respond(error);
    assert.equal(status, 503);
    assert.equal(String(body.error).includes("mongodb.net"), false, String(body.error));
});

check("mapped Prisma codes keep their useful message", async () => {
    // P2025 carries no infrastructure detail and drives real UX, so it must
    // survive the guard rather than being flattened into a 503.
    const error: any = new Error("Requested record was not found.");
    error.code = "P2025";
    const { status } = await respond(error);
    assert.equal(status, 404, "P2025 should still map to 404");
});

check("duplicate-key conflicts still map to 409", async () => {
    const error: any = new Error("Unique constraint failed");
    error.code = "P2002";
    const { status } = await respond(error);
    assert.equal(status, 409);
});

check("ordinary validation messages still reach the caller", async () => {
    const { status, body } = await respond(new Error("Invalid appointment date"));
    assert.equal(status, 400);
    assert.equal(body.error, "Invalid appointment date");
});

async function run() {
    let failed = 0;
    for (const [name, fn] of checks) {
        try {
            await fn();
            console.log(`  ok   ${name}`);
        } catch (error) {
            failed += 1;
            console.error(`  FAIL ${name}`);
            console.error(`       ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    console.log(`\n${checks.length - failed}/${checks.length} passed`);
    if (failed > 0) {
        console.error("\nAPI responses are leaking internal detail. Do not deploy.");
        process.exit(1);
    }
}

run();
