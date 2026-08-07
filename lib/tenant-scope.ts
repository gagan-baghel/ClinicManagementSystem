/**
 * Pure query-rewriting rules for tenant isolation.
 *
 * Kept separate from lib/db.ts so the logic that decides what gets filtered can
 * be exercised without a database connection — see scripts/check-tenant-scope.ts.
 */

/**
 * Models that hold per-clinic data. Every query against these is filtered by
 * the caller's clinicId, and every create has clinicId stamped on it.
 *
 * Deliberately excluded:
 *  - Child records only reachable through an already-scoped parent (BillItem,
 *    PrescriptionItem, AppointmentStatusTransition, AdmissionUpdate).
 *    Duplicating the tenant key on those invites drift with no gain.
 *  - Infrastructure tables with no tenant meaning: the three lock tables,
 *    RateLimitCounter, and PasswordResetToken (looked up by token hash before
 *    the user is known).
 */
export const TENANT_MODELS = new Set([
    "User",
    "Patient",
    "Appointment",
    "Encounter",
    "Prescription",
    "Bill",
    "Service",
    "AuditLog",
    "RealtimeEvent",
    "Admission",
    "AiConfig",
]);

/** Operations whose `where` must be narrowed to the tenant. */
export const WHERE_OPERATIONS = new Set([
    "findUnique",
    "findUniqueOrThrow",
    "findFirst",
    "findFirstOrThrow",
    "findMany",
    "count",
    "aggregate",
    "groupBy",
    "update",
    "updateMany",
    "delete",
    "deleteMany",
]);

/** Operations whose `data` must carry the tenant key. */
export const CREATE_OPERATIONS = new Set(["create", "createMany"]);

/** Stamp clinicId onto a create payload — `createMany` passes an array. */
export function stampClinicId(data: unknown, clinicId: string): unknown {
    if (Array.isArray(data)) {
        return data.map((row) => ({ ...row, clinicId }));
    }
    return { ...(data as Record<string, unknown>), clinicId };
}

/**
 * Rewrite Prisma query args so they cannot escape the given clinic.
 *
 * clinicId is applied last in every case, so a caller-supplied clinicId can
 * never widen the scope — an attempt to read another clinic's rows becomes a
 * query that simply matches nothing.
 */
export function applyTenantScope(
    model: string,
    operation: string,
    args: unknown,
    clinicId: string
): unknown {
    if (!TENANT_MODELS.has(model)) {
        return args;
    }

    const next: any = { ...((args as object) ?? {}) };

    if (WHERE_OPERATIONS.has(operation)) {
        next.where = { ...(next.where ?? {}), clinicId };
    }

    if (CREATE_OPERATIONS.has(operation)) {
        next.data = stampClinicId(next.data, clinicId);
    }

    if (operation === "upsert") {
        next.where = { ...(next.where ?? {}), clinicId };
        next.create = stampClinicId(next.create, clinicId);
    }

    return next;
}
