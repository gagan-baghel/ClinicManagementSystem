/**
 * Self-check for tenant isolation. No database, no test framework — run it with:
 *
 *   npm run check:tenancy
 *
 * If any assertion here fails, one clinic can read or write another clinic's
 * data. Treat a failure as a release blocker.
 */
import assert from "node:assert/strict";
import { applyTenantScope, stampClinicId, TENANT_MODELS } from "../lib/tenant-scope";
import {
    beginTenantScope,
    currentClinicId,
    enterClinic,
    getClinicId,
    requireClinicId,
    runInClinic,
    withoutTenantScope,
} from "../lib/tenant-context";

const checks: Array<[string, () => void | Promise<void>]> = [];
function check(name: string, fn: () => void | Promise<void>) {
    checks.push([name, fn]);
}

// ---------------------------------------------------------------- query rewriting

check("findMany gets a clinic filter", () => {
    const out: any = applyTenantScope("Patient", "findMany", { where: { status: "Active" } }, "c1");
    assert.deepEqual(out.where, { status: "Active", clinicId: "c1" });
});

check("findMany with no args still gets a filter", () => {
    const out: any = applyTenantScope("Patient", "findMany", undefined, "c1");
    assert.equal(out.where.clinicId, "c1");
});

check("findUnique by id is narrowed to the clinic", () => {
    // Without this, an id guessed from another clinic would resolve.
    const out: any = applyTenantScope("Bill", "findUnique", { where: { id: "abc" } }, "c1");
    assert.deepEqual(out.where, { id: "abc", clinicId: "c1" });
});

check("a caller-supplied clinicId cannot widen scope", () => {
    const out: any = applyTenantScope("Patient", "findMany", { where: { clinicId: "victim" } }, "c1");
    assert.equal(out.where.clinicId, "c1", "context clinic must win over caller input");
});

check("update and delete are scoped", () => {
    for (const op of ["update", "delete", "updateMany", "deleteMany"]) {
        const out: any = applyTenantScope("Bill", op, { where: { id: "abc" } }, "c1");
        assert.equal(out.where.clinicId, "c1", `${op} must be scoped`);
    }
});

check("aggregate, count and groupBy are scoped", () => {
    for (const op of ["count", "aggregate", "groupBy"]) {
        const out: any = applyTenantScope("Bill", op, {}, "c1");
        assert.equal(out.where.clinicId, "c1", `${op} must be scoped`);
    }
});

check("create is stamped", () => {
    const out: any = applyTenantScope("Patient", "create", { data: { name: "A" } }, "c1");
    assert.deepEqual(out.data, { name: "A", clinicId: "c1" });
});

check("createMany stamps every row", () => {
    const out: any = applyTenantScope(
        "Service",
        "createMany",
        { data: [{ name: "A" }, { name: "B" }] },
        "c1"
    );
    assert.deepEqual(out.data, [
        { name: "A", clinicId: "c1" },
        { name: "B", clinicId: "c1" },
    ]);
});

check("upsert scopes the lookup and stamps the insert", () => {
    const out: any = applyTenantScope(
        "AiConfig",
        "upsert",
        { where: { clinicId: "other" }, create: { provider: "openai" }, update: {} },
        "c1"
    );
    assert.equal(out.where.clinicId, "c1");
    assert.equal(out.create.clinicId, "c1");
});

check("non-tenant models pass through untouched", () => {
    const args = { where: { key: "lock:1" } };
    assert.equal(applyTenantScope("AppointmentSlotLock", "findUnique", args, "c1"), args);
    assert.equal(applyTenantScope("PasswordResetToken", "findUnique", args, "c1"), args);
    assert.equal(applyTenantScope("RateLimitCounter", "update", args, "c1"), args);
});

check("child models are not scoped, since their parent is", () => {
    for (const model of ["BillItem", "PrescriptionItem", "AppointmentStatusTransition"]) {
        assert.equal(TENANT_MODELS.has(model), false, `${model} should not be tenant-scoped`);
    }
});

check("every model holding patient data is scoped", () => {
    for (const model of ["Patient", "Appointment", "Encounter", "Prescription", "Bill", "Admission"]) {
        assert.equal(TENANT_MODELS.has(model), true, `${model} MUST be tenant-scoped`);
    }
});

check("stampClinicId does not mutate its input", () => {
    const row = { name: "A" };
    stampClinicId(row, "c1");
    assert.deepEqual(row, { name: "A" });
});

// ------------------------------------------------------------------ fail-closed

check("a tenant query with no context throws", () => {
    assert.throws(() => requireClinicId("Patient", "findMany"), /Tenant scope missing/);
});

check("withoutTenantScope returns null rather than throwing", async () => {
    await withoutTenantScope(() => {
        assert.equal(requireClinicId("Patient", "findMany"), null);
    });
});

// Regression: Prisma query builders are lazy — the query does not start until
// the *awaiter* calls .then(). If withoutTenantScope handed that unexecuted
// thenable back, it would run after the scope exited and throw as unscoped.
// This broke login. The stand-in below mimics PrismaPromise: work happens
// inside then(), not when the object is constructed.
check("withoutTenantScope covers lazily-executed queries", async () => {
    const lazyQuery = () => ({
        then(resolve: (value: string | null) => void, reject: (error: unknown) => void) {
            try {
                resolve(requireClinicId("User", "findUnique"));
            } catch (error) {
                reject(error);
            }
        },
    });

    const result = await withoutTenantScope(() => lazyQuery() as unknown as Promise<string | null>);
    assert.equal(result, null, "a lazy query must still execute inside the unscoped context");
});

check("withoutTenantScope restores the previous clinic afterwards", async () => {
    await runInClinic("c1", async () => {
        await withoutTenantScope(async () => {
            assert.equal(getClinicId(), null);
        });
        assert.equal(getClinicId(), "c1", "clinic must be restored after the escape hatch");
    });
});

check("runInClinic binds and restores context", () => {
    runInClinic("c1", () => {
        assert.equal(getClinicId(), "c1");
        assert.equal(requireClinicId("Patient", "findMany"), "c1");
    });
    assert.equal(getClinicId(), null, "context must not leak past the callback");
});

check("clinics do not bleed into each other", () => {
    runInClinic("a", () => {
        runInClinic("b", () => assert.equal(getClinicId(), "b"));
        assert.equal(getClinicId(), "a", "inner scope must not overwrite the outer one");
    });
});

check("currentClinicId throws outside a request", () => {
    assert.throws(() => currentClinicId(), /No clinic in scope/);
});

check("enterClinic binds the current execution", () => {
    runInClinic("seed", () => {
        enterClinic("c9");
        assert.equal(getClinicId(), "c9");
    });
});

// The check that actually matters in production, and the one whose absence let
// a totally broken build pass: the clinic has to survive the `await` that a
// route handler does on requireAuth. `enterWith` alone does not — it binds the
// callee's frame, so the handler resumes with no store and every query throws.
check("the clinic set inside an awaited requireAuth reaches the caller", async () => {
    // Mirrors requireAuth: sync scope open, an unscoped pre-auth lookup, awaits,
    // then the clinic.
    async function fakeRequireAuth() {
        beginTenantScope();
        await withoutTenantScope(async () => {
            await new Promise((resolve) => setTimeout(resolve, 1));
            return { clinicId: "c1" };
        });
        await new Promise((resolve) => setTimeout(resolve, 1));
        enterClinic("c1");
    }

    // Mirrors a route handler.
    await fakeRequireAuth();
    await new Promise((resolve) => setTimeout(resolve, 1));
    assert.equal(getClinicId(), "c1", "route handler lost the clinic after awaiting requireAuth");
    assert.equal(requireClinicId("Patient", "findMany"), "c1");
});

check("concurrent requests never see each other's clinic", async () => {
    async function handle(clinicId: string) {
        beginTenantScope();
        await new Promise((resolve) => setTimeout(resolve, Math.random() * 20));
        enterClinic(clinicId);
        await new Promise((resolve) => setTimeout(resolve, Math.random() * 20));
        return getClinicId();
    }

    const seen = await Promise.all([handle("a"), handle("b"), handle("c")]);
    assert.deepEqual(seen, ["a", "b", "c"]);
});

check("a request whose auth fails stays fail-closed", async () => {
    async function rejectedAuth() {
        beginTenantScope();
        await new Promise((resolve) => setTimeout(resolve, 1));
        // no enterClinic — the caller was never authorised
    }

    await rejectedAuth();
    assert.throws(() => requireClinicId("Patient", "findMany"), /Tenant scope missing/);
});

// ------------------------------------------------------------------------- run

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
        console.error("\nTenant isolation is broken. Do not deploy.");
        process.exit(1);
    }
}

run();
