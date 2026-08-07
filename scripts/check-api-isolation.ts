/**
 * Integration check against a RUNNING server and a real database.
 *
 *   npm run dev                 # in one terminal
 *   npm run check:api           # in another
 *
 * Covers the two things most expensive to get wrong:
 *   1. Cross-tenant isolation — clinic A must not see clinic B's data.
 *   2. The money path — checkout, payment, refund.
 *
 * Uses fetch and the real HTTP API rather than a browser driver: the security
 * boundary is the API, and this needs no extra dependency to run in CI.
 *
 * Fixtures are created directly in the database and removed afterwards.
 */
import "./load-env";
import { randomBytes } from "crypto";
import * as bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const BASE_URL = process.env.APP_URL || "http://localhost:3000";
const raw = new PrismaClient(); // unextended: fixtures span two clinics on purpose

const suffix = randomBytes(4).toString("hex");
const CLINIC_A = `test_a_${suffix}`;
const CLINIC_B = `test_b_${suffix}`;
const PASSWORD = "TestPass123";

type Session = { cookie: string; clinicId: string };

let failures = 0;
function assert(condition: unknown, message: string) {
    if (condition) {
        console.log(`  ok   ${message}`);
    } else {
        failures += 1;
        console.error(`  FAIL ${message}`);
    }
}

async function api(path: string, session: Session | null, init: RequestInit = {}) {
    const response = await fetch(`${BASE_URL}${path}`, {
        ...init,
        headers: {
            "Content-Type": "application/json",
            ...(session ? { cookie: session.cookie } : {}),
            ...(init.headers || {}),
        },
    });
    const text = await response.text();
    let body: any = null;
    try {
        body = text ? JSON.parse(text) : null;
    } catch {
        body = text;
    }
    return { status: response.status, body };
}

async function login(email: string, clinicId: string): Promise<Session> {
    const response = await fetch(`${BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: PASSWORD }),
    });

    if (!response.ok) {
        throw new Error(`Login failed for ${email}: ${response.status} ${await response.text()}`);
    }

    const setCookie = response.headers.get("set-cookie");
    if (!setCookie) throw new Error(`No session cookie returned for ${email}`);

    return { cookie: setCookie.split(";")[0], clinicId };
}

async function seedFixtures() {
    const hashed = await bcrypt.hash(PASSWORD, 10);

    for (const clinicId of [CLINIC_A, CLINIC_B]) {
        await raw.user.create({
            data: {
                email: `admin-${clinicId}@example.test`,
                password: hashed,
                name: `Admin ${clinicId}`,
                role: "admin",
                clinicId,
                isActive: true,
            },
        });
        await raw.patient.create({
            data: {
                clinicId,
                name: `Patient ${clinicId}`,
                age: 40,
                gender: "Male",
                phone: `9${Math.floor(100000000 + Math.random() * 899999999)}`,
            },
        });
    }
}

async function cleanupFixtures() {
    const clinics = { in: [CLINIC_A, CLINIC_B] };
    await raw.billItem.deleteMany({ where: { bill: { clinicId: clinics } } });
    await raw.bill.deleteMany({ where: { clinicId: clinics } });
    await raw.auditLog.deleteMany({ where: { clinicId: clinics } });
    await raw.appointment.deleteMany({ where: { clinicId: clinics } });
    await raw.patient.deleteMany({ where: { clinicId: clinics } });
    await raw.user.deleteMany({ where: { clinicId: clinics } });
}

async function main() {
    console.log(`Checking ${BASE_URL}\n`);

    // Fail fast with a clear message rather than a wall of fetch errors.
    try {
        await fetch(`${BASE_URL}/api/auth/me`);
    } catch {
        console.error(`Cannot reach ${BASE_URL}. Start the app first (npm run dev).`);
        process.exit(1);
    }

    await seedFixtures();

    try {
        const a = await login(`admin-${CLINIC_A}@example.test`, CLINIC_A);
        const b = await login(`admin-${CLINIC_B}@example.test`, CLINIC_B);

        // ------------------------------------------------ cross-tenant isolation
        console.log("Tenant isolation");

        const aPatients = await api("/api/patients", a);
        const bPatients = await api("/api/patients", b);

        assert(aPatients.status === 200 && Array.isArray(aPatients.body), "clinic A can list its patients");
        assert(
            aPatients.body.every((p: any) => p.clinicId === CLINIC_A),
            "clinic A's patient list contains only clinic A records"
        );
        assert(
            bPatients.body.every((p: any) => p.clinicId === CLINIC_B),
            "clinic B's patient list contains only clinic B records"
        );

        const bPatientId = bPatients.body[0]?.id;
        assert(Boolean(bPatientId), "clinic B fixture patient exists");

        // The direct-object-reference attack: a valid id from another tenant.
        const stolen = await api(`/api/patients/${bPatientId}`, a);
        assert(
            stolen.status === 404 || stolen.status === 403,
            `clinic A gets ${stolen.status} fetching clinic B's patient by id (must not be 200)`
        );

        const stolenWrite = await api(`/api/patients/${bPatientId}`, a, {
            method: "PATCH",
            body: JSON.stringify({ name: "OVERWRITTEN" }),
        });
        assert(
            stolenWrite.status !== 200,
            `clinic A cannot overwrite clinic B's patient (got ${stolenWrite.status})`
        );

        const stillIntact = await raw.patient.findUnique({ where: { id: bPatientId } });
        assert(stillIntact?.name !== "OVERWRITTEN", "clinic B's patient record is unmodified");

        const aUsers = await api("/api/users", a);
        assert(
            Array.isArray(aUsers.body?.users ?? aUsers.body) &&
            (aUsers.body?.users ?? aUsers.body).every((u: any) => u.clinicId === CLINIC_A),
            "clinic A's user directory contains only clinic A staff"
        );

        // ------------------------------------------------------ unauthenticated
        console.log("\nAuthentication");
        const anon = await api("/api/patients", null);
        assert(anon.status === 401, `unauthenticated patient list is rejected (got ${anon.status})`);

        // ------------------------------------------------------------ money path
        console.log("\nBilling");
        const aPatientId = aPatients.body[0]?.id;

        const bill = await api("/api/billing", a, {
            method: "POST",
            body: JSON.stringify({
                patientId: aPatientId,
                items: [{ description: "Consultation", amount: 500 }],
                paymentMethod: "Cash",
            }),
        });
        assert(bill.status === 201 || bill.status === 200, `bill created (got ${bill.status})`);

        const billId = bill.body?.id;
        if (billId) {
            assert(bill.body.clinicId === CLINIC_A, "new bill is stamped with the creating clinic");

            const crossRead = await api(`/api/billing/${billId}`, b);
            assert(
                crossRead.status !== 200,
                `clinic B cannot read clinic A's bill (got ${crossRead.status})`
            );

            const refund = await api(`/api/payments/${billId}/refund`, b, {
                method: "POST",
                body: JSON.stringify({ reason: "cross-tenant refund attempt" }),
            });
            assert(
                refund.status !== 200,
                `clinic B cannot refund clinic A's bill (got ${refund.status})`
            );
        }
    } finally {
        await cleanupFixtures();
        await raw.$disconnect();
    }

    console.log(`\n${failures === 0 ? "All checks passed." : `${failures} check(s) FAILED.`}`);
    process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (error) => {
    console.error("Check crashed:", error);
    await cleanupFixtures().catch(() => undefined);
    await raw.$disconnect();
    process.exit(1);
});
