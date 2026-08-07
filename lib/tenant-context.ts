import { AsyncLocalStorage } from "async_hooks";

/**
 * Request-scoped tenant context.
 *
 * Every authenticated request establishes the caller's clinicId here (see
 * `requireAuth` in lib/rbac.ts). The Prisma extension in lib/db.ts reads it and
 * injects `clinicId` into every query against a tenant-scoped model, so no
 * individual route can forget to scope a query and leak another clinic's data.
 *
 * The store is deliberately fail-closed: a tenant-scoped query with no context
 * throws rather than returning unscoped rows.
 */
type TenantStore = {
    clinicId: string | null;
    /** True only inside an explicit withoutTenantScope() block. */
    unscoped: boolean;
};

/**
 * Pinned to globalThis, the same way the Prisma client singleton is.
 *
 * Next.js compiles server code into several bundles, and this module can be
 * instantiated more than once across them — route handlers in one, the Prisma
 * client's module graph in another. Two module copies mean two AsyncLocalStorage
 * instances: one side calls run() while the other reads an empty store, so every
 * tenant query fails as unscoped even though the caller did establish context.
 * A single instance on globalThis is what makes the store actually shared.
 */
const globalForTenant = globalThis as unknown as {
    __tenantStorage__: AsyncLocalStorage<TenantStore> | undefined;
};

const storage: AsyncLocalStorage<TenantStore> =
    globalForTenant.__tenantStorage__ ?? new AsyncLocalStorage<TenantStore>();

globalForTenant.__tenantStorage__ = storage;

/**
 * Open an empty tenant scope for the current request and return the mutable
 * store backing it.
 *
 * MUST be called synchronously, before the caller's first `await`. An async
 * function body runs synchronously in its *caller's* async context up to that
 * first await, so `enterWith` here binds the route handler's context — not just
 * `requireAuth`'s. That is the whole point: `enterWith` called after an await
 * only affects the callee's own frame, so the route handler that awaited
 * `requireAuth` would resume with no store at all and every tenant query would
 * throw. `enterClinic` then fills in the clinic by mutating this same object,
 * which the route handler already holds a reference to.
 *
 * The store object is created fresh per call, so concurrent requests never
 * share one.
 */
export function beginTenantScope(): TenantStore {
    const store: TenantStore = { clinicId: null, unscoped: false };
    storage.enterWith(store);
    return store;
}

/**
 * Bind the current request to a clinic.
 *
 * Mutates the store opened by `beginTenantScope` rather than calling
 * `enterWith` again — see the note above for why a second `enterWith` mid-flow
 * would not reach the caller. Falls back to `enterWith` when no scope is open
 * (scripts, tests), where the caller is the one establishing context anyway.
 */
export function enterClinic(clinicId: string): void {
    const store = storage.getStore();
    if (store && !store.unscoped) {
        store.clinicId = clinicId;
        return;
    }
    storage.enterWith({ clinicId, unscoped: false });
}

/** Run `fn` bound to a clinic. Preferred where a callback boundary is natural. */
export function runInClinic<T>(clinicId: string, fn: () => T): T {
    return storage.run({ clinicId, unscoped: false }, fn);
}

/**
 * Escape hatch for genuinely cross-tenant work: the backfill script, platform
 * admin tooling, and pre-authentication lookups. Every use should be obvious
 * and rare — if you reach for this in a request handler, it is probably a bug.
 *
 * Always async, and it awaits `fn` internally. That detail matters: Prisma
 * query builders are lazy, so `withoutTenantScope(() => db.user.findUnique(…))`
 * would otherwise return an unexecuted promise that only runs once awaited by
 * the caller — after this scope has already exited, leaving the query to throw
 * as unscoped. Awaiting inside keeps execution within the escape hatch no
 * matter how the call site is written.
 */
export async function withoutTenantScope<T>(fn: () => T | Promise<T>): Promise<T> {
    return storage.run({ clinicId: null, unscoped: true }, async () => await fn());
}

export function getTenantStore(): TenantStore | undefined {
    return storage.getStore();
}

export function getClinicId(): string | null {
    return storage.getStore()?.clinicId ?? null;
}

/**
 * The current clinic, or throw. For create payloads, where the tenant key is a
 * required column and the type system should catch a missing one.
 */
export function currentClinicId(): string {
    const clinicId = storage.getStore()?.clinicId;
    if (!clinicId) {
        throw new Error(
            "No clinic in scope. This code path must run inside an authenticated request."
        );
    }
    return clinicId;
}

/**
 * Resolve the clinic for a tenant-scoped query, or throw. Throwing is the point:
 * a missing context means the query would otherwise run unscoped.
 */
export function requireClinicId(model: string, operation: string): string | null {
    const store = storage.getStore();

    if (store?.unscoped) return null;

    if (!store?.clinicId) {
        throw new Error(
            `Tenant scope missing for ${model}.${operation}. ` +
            `Authenticated requests must call requireAuth/requirePermission before touching tenant data. ` +
            `For deliberate cross-tenant access, wrap the call in withoutTenantScope().`
        );
    }

    return store.clinicId;
}
