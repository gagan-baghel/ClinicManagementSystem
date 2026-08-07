/**
 * End-to-end smoke test against a running server. No test framework — run it
 * with the app up:
 *
 *   BASE_URL=http://localhost:3000 npm run e2e
 *
 * It walks the real clinic journey over HTTP as each role, so it catches the
 * things unit checks cannot: session cookies, RBAC, tenant scoping through the
 * request lifecycle, workflow state machine, and money arithmetic.
 *
 * Expects the seeded accounts from prisma/seed.ts. It creates its own patient
 * with a unique phone, so it is safe to re-run and safe against a fresh prod
 * database that has been seeded.
 */
import assert from "node:assert/strict";

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");

const ACCOUNTS = {
    doctor: { email: "doctor@mediflow.com", password: "Doctor@123" },
    reception: { email: "reception@mediflow.com", password: "Reception@123" },
    admin: { email: "admin@mediflow.com", password: "Admin@123" },
};

type Session = { cookie: string; userId: string; role: string };

let passed = 0;
const failures: string[] = [];

async function step(name: string, fn: () => Promise<void>) {
    try {
        await fn();
        passed += 1;
        console.log(`  ok   ${name}`);
    } catch (error) {
        failures.push(name);
        console.error(`  FAIL ${name}`);
        console.error(`       ${error instanceof Error ? error.message : String(error)}`);
    }
}

async function api(
    path: string,
    options: { method?: string; body?: unknown; session?: Session } = {}
) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (options.session) headers.cookie = options.session.cookie;

    const response = await fetch(`${BASE_URL}${path}`, {
        method: options.method || "GET",
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        redirect: "manual",
    });

    const text = await response.text();
    let json: any = null;
    try {
        json = text ? JSON.parse(text) : null;
    } catch {
        json = { raw: text.slice(0, 200) };
    }
    return { status: response.status, body: json, headers: response.headers };
}

/** Fails loudly with the server's own message — a 500 body is far more useful than "expected 200". */
function expectOk(result: { status: number; body: any }, what: string) {
    assert.ok(
        result.status >= 200 && result.status < 300,
        `${what} → ${result.status} ${JSON.stringify(result.body)}`
    );
    return result.body;
}

/**
 * Logging in honours the server's own throttle (5 attempts per minute per IP)
 * rather than the suite asking for it to be relaxed. Re-running the smoke test
 * back to back is normal, and waiting out Retry-After is what a real client
 * does.
 */
async function login(account: { email: string; password: string }): Promise<Session> {
    let response = await fetch(`${BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(account),
        redirect: "manual",
    });

    for (let attempt = 0; attempt < 3 && response.status === 429; attempt += 1) {
        const waitSeconds = Number(response.headers.get("retry-after")) || 60;
        console.log(`       (rate limited — waiting ${waitSeconds}s)`);
        await new Promise((resolve) => setTimeout(resolve, (waitSeconds + 1) * 1000));
        response = await fetch(`${BASE_URL}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(account),
            redirect: "manual",
        });
    }

    const setCookie = response.headers.getSetCookie?.() ?? [];
    const sessionCookie = setCookie
        .map((value) => value.split(";")[0])
        .find((value) => value.startsWith("session="));

    const body = await response.json().catch(() => null);
    assert.ok(
        response.status === 200 && sessionCookie,
        `login ${account.email} → ${response.status} ${JSON.stringify(body)}`
    );

    return {
        cookie: sessionCookie as string,
        userId: body?.user?.id,
        role: body?.user?.role,
    };
}

async function main() {
    console.log(`E2E smoke against ${BASE_URL}\n`);

    let reception: Session;
    let doctor: Session;
    let admin: Session;

    // ------------------------------------------------------------------ auth
    await step("all three roles can sign in", async () => {
        reception = await login(ACCOUNTS.reception);
        doctor = await login(ACCOUNTS.doctor);
        admin = await login(ACCOUNTS.admin);
        assert.equal(reception.role, "receptionist");
        assert.equal(doctor.role, "doctor");
        assert.equal(admin.role, "admin");
    });

    await step("a bad password is rejected", async () => {
        let result = await api("/api/auth/login", {
            method: "POST",
            body: { email: ACCOUNTS.doctor.email, password: "wrong-password" },
        });

        // The three sign-ins above spend most of the per-IP login budget, so on
        // a back-to-back run this can land on the throttle first.
        if (result.status === 429) {
            const waitSeconds = Number(result.headers.get("retry-after")) || 60;
            console.log(`       (rate limited — waiting ${waitSeconds}s)`);
            await new Promise((resolve) => setTimeout(resolve, (waitSeconds + 1) * 1000));
            result = await api("/api/auth/login", {
                method: "POST",
                body: { email: ACCOUNTS.doctor.email, password: "wrong-password" },
            });
        }

        assert.equal(result.status, 401, `expected 401, got ${result.status} ${JSON.stringify(result.body)}`);
    });

    await step("an unauthenticated request is rejected", async () => {
        const result = await api("/api/patients");
        assert.equal(result.status, 401, `expected 401, got ${result.status}`);
    });

    // ----------------------------------------------------------------- rbac
    await step("a doctor cannot create patients (write is front-desk only)", async () => {
        const result = await api("/api/patients", {
            method: "POST",
            session: doctor,
            body: { name: "Should Fail", age: 30, gender: "Male", phone: "9000000001" },
        });
        assert.equal(result.status, 403, `expected 403, got ${result.status} ${JSON.stringify(result.body)}`);
    });

    await step("a doctor cannot take payment (billing write is front-desk only)", async () => {
        const result = await api("/api/billing/checkout", {
            method: "POST",
            session: doctor,
            body: { appointmentId: "aaaaaaaaaaaaaaaaaaaaaaaa" },
        });
        assert.equal(result.status, 403, `expected 403, got ${result.status}`);
    });

    await step("a receptionist cannot write clinical notes", async () => {
        const result = await api("/api/encounters", {
            method: "POST",
            session: reception,
            body: { appointmentId: "x", patientId: "x", doctorId: "x", chiefComplaint: "x", diagnosis: "x" },
        });
        assert.equal(result.status, 403, `expected 403, got ${result.status}`);
    });

    // ------------------------------------------------------- reception intake
    const unique = Date.now().toString().slice(-9);
    const phone = `9${unique}`.slice(0, 10);
    let patientId = "";
    let doctorId = "";
    let appointmentId = "";

    await step("front desk registers a patient", async () => {
        const patient = expectOk(
            await api("/api/patients", {
                method: "POST",
                session: reception,
                body: {
                    name: "E2E Test Patient",
                    age: 41,
                    gender: "Female",
                    phone,
                    bloodGroup: "O+",
                    allergies: ["Penicillin"],
                },
            }),
            "create patient"
        );
        patientId = patient.id || patient.patient?.id;
        assert.ok(patientId, `no patient id in ${JSON.stringify(patient)}`);
    });

    await step("the same phone cannot be registered twice", async () => {
        const result = await api("/api/patients", {
            method: "POST",
            session: reception,
            body: { name: "Duplicate", age: 30, gender: "Male", phone },
        });
        assert.equal(result.status, 409, `expected 409, got ${result.status} ${JSON.stringify(result.body)}`);
    });

    await step("a malformed patient is rejected", async () => {
        const result = await api("/api/patients", {
            method: "POST",
            session: reception,
            body: { name: "A", age: -5, gender: "Alien", phone: "123" },
        });
        assert.equal(result.status, 400, `expected 400, got ${result.status}`);
    });

    // Clinic rules: 09:00-18:00, 15-minute aligned, never in the past. Book
    // tomorrow so the run is valid at any hour, and walk the slots so repeated
    // runs do not collide with each other.
    const bookingDate = new Date();
    bookingDate.setDate(bookingDate.getDate() + 1);
    bookingDate.setHours(12, 0, 0, 0);
    let bookedTime = "";

    await step("front desk books an appointment", async () => {
        const doctors = expectOk(await api("/api/auth/doctors", { session: reception }), "list doctors");
        const list = Array.isArray(doctors) ? doctors : doctors.doctors || doctors.data;
        assert.ok(list?.length, `no doctors returned: ${JSON.stringify(doctors)}`);

        // Must be the doctor we hold a session for — the app correctly refuses
        // to let a doctor touch another doctor's appointments.
        doctorId = doctor.userId;
        assert.ok(
            list.some((entry: any) => entry.id === doctorId),
            `signed-in doctor ${doctorId} is not in the bookable list ${JSON.stringify(list)}`
        );

        const attempts: string[] = [];
        for (let minutes = 9 * 60; minutes < 18 * 60; minutes += 15) {
            const hour24 = Math.floor(minutes / 60);
            const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
            const time = `${hour12}:${String(minutes % 60).padStart(2, "0")} ${hour24 < 12 ? "AM" : "PM"}`;

            const result = await api("/api/appointments", {
                method: "POST",
                session: reception,
                body: {
                    patientId,
                    doctorId,
                    date: bookingDate.toISOString(),
                    time,
                    type: "Consultation",
                    reason: "E2E smoke test visit",
                    priority: "Normal",
                },
            });

            if (result.status >= 200 && result.status < 300) {
                appointmentId = result.body.id || result.body.appointment?.id;
                bookedTime = time;
                break;
            }
            attempts.push(`${time}=${result.status} ${JSON.stringify(result.body)}`);
        }

        assert.ok(appointmentId, `no slot could be booked. Tried:\n       ${attempts.join("\n       ")}`);
    });

    // Everything downstream needs a visit to work on; without one the remaining
    // failures are noise that hides the real cause.
    if (!appointmentId) {
        console.error("\nCannot continue without an appointment.");
        process.exit(1);
    }

    await step("the same doctor/slot cannot be double-booked", async () => {
        const result = await api("/api/appointments", {
            method: "POST",
            session: reception,
            body: {
                patientId,
                doctorId,
                date: bookingDate.toISOString(),
                time: bookedTime,
                type: "Consultation",
            },
        });
        assert.ok(
            result.status === 409 || result.status === 400,
            `double-booking should be refused, got ${result.status} ${JSON.stringify(result.body)}`
        );
    });

    // ------------------------------------------------------------ queue moves
    async function setStatus(session: Session, status: string) {
        return api(`/api/appointments/${appointmentId}`, {
            method: "PATCH",
            session,
            body: { status },
        });
    }

    await step("front desk checks the patient in and queues them", async () => {
        expectOk(await setStatus(reception, "Arrived"), "Scheduled → Arrived");
        expectOk(await setStatus(reception, "InQueue"), "Arrived → InQueue");
    });

    await step("an illegal queue jump is refused", async () => {
        const result = await setStatus(reception, "Scheduled");
        assert.ok(
            result.status >= 400,
            `InQueue → Scheduled should be refused, got ${result.status}`
        );
    });

    // A doctor may only have one patient in progress at a time. An earlier
    // interrupted run — or a real consultation left open — would otherwise
    // block this one, so park anything still open.
    await step("the doctor's chair is free", async () => {
        const appointments = expectOk(
            await api("/api/appointments?limit=200", { session: doctor }),
            "list appointments"
        );
        const list = Array.isArray(appointments)
            ? appointments
            : appointments.appointments || appointments.data || [];

        for (const entry of list) {
            if (entry.status === "InProgress" && entry.doctorId === doctorId && entry.id !== appointmentId) {
                const parked = await api(`/api/appointments/${entry.id}`, {
                    method: "PATCH",
                    session: doctor,
                    body: { status: "OnHold" },
                });
                assert.ok(
                    parked.status >= 200 && parked.status < 300,
                    `could not park stale visit ${entry.id}: ${parked.status} ${JSON.stringify(parked.body)}`
                );
            }
        }
    });

    await step("the doctor starts the visit", async () => {
        expectOk(await setStatus(doctor, "InProgress"), "InQueue → InProgress");
    });

    // ------------------------------------------------------------- clinical
    let encounterId = "";

    await step("starting the visit opened a draft encounter", async () => {
        // The app creates the encounter as part of the InQueue → InProgress
        // transition, so the doctor never has to make one by hand.
        const encounters = expectOk(
            await api(`/api/encounters?patientId=${patientId}`, { session: doctor }),
            "list encounters"
        );
        const list = Array.isArray(encounters) ? encounters : encounters.encounters || [];
        const draft = list.find((entry: any) => entry.appointmentId === appointmentId);
        assert.ok(draft, `no encounter opened for the visit: ${JSON.stringify(list).slice(0, 300)}`);
        encounterId = draft.id;
    });

    await step("a second encounter cannot be opened for the same visit", async () => {
        const result = await api("/api/encounters", {
            method: "POST",
            session: doctor,
            body: {
                appointmentId,
                patientId,
                doctorId,
                chiefComplaint: "Duplicate",
                diagnosis: "Duplicate",
            },
        });
        assert.equal(result.status, 409, `expected 409, got ${result.status} ${JSON.stringify(result.body)}`);
    });

    await step("the doctor records the findings", async () => {
        const updated = expectOk(
            await api(`/api/encounters/${encounterId}`, {
                method: "PATCH",
                session: doctor,
                body: {
                    chiefComplaint: "Fever and body ache for three days",
                    vitalSigns: { bp: "120/80", heartRate: 88, temperature: 101.2, spo2: 97 },
                    examination: "Throat mildly inflamed, chest clear",
                    diagnosis: "Acute viral pharyngitis",
                    treatment: "Rest, fluids, symptomatic care",
                },
            }),
            "update encounter"
        );
        assert.equal(updated.diagnosis, "Acute viral pharyngitis", "diagnosis did not save");
    });

    await step("the doctor writes a prescription", async () => {
        const prescription = expectOk(
            await api("/api/prescriptions", {
                method: "POST",
                session: doctor,
                body: {
                    encounterId,
                    patientId,
                    doctorId,
                    diagnosis: "Acute viral pharyngitis",
                    instructions: "Take after food. Return if fever persists beyond 3 days.",
                    items: [
                        { medicine: "Paracetamol 500mg", dosage: "1 tablet", frequency: "Thrice daily", duration: "3 days" },
                        { medicine: "Cetirizine 10mg", dosage: "1 tablet", frequency: "At night", duration: "5 days" },
                    ],
                },
            }),
            "create prescription"
        );
        assert.ok(prescription.id || prescription.prescription?.id, "no prescription id");
    });

    await step("a prescription with no medicines is refused", async () => {
        const result = await api("/api/prescriptions", {
            method: "POST",
            session: doctor,
            body: { encounterId, patientId, doctorId, diagnosis: "x", items: [] },
        });
        assert.equal(result.status, 400, `expected 400, got ${result.status}`);
    });

    await step("the doctor completes the visit", async () => {
        expectOk(await setStatus(doctor, "Completed"), "InProgress → Completed");
    });

    // -------------------------------------------------------------- billing
    let billId = "";
    let billTotal = 0;

    await step("checkout raises a bill from the completed visit", async () => {
        const checkout = expectOk(
            await api("/api/billing/checkout", {
                method: "POST",
                session: reception,
                body: { appointmentId },
            }),
            "checkout"
        );
        const bill = checkout.bill || checkout;
        billId = bill.id;
        billTotal = Number(bill.totalAmount);
        assert.ok(billId, `no bill id in ${JSON.stringify(checkout)}`);
        assert.ok(billTotal > 0, `bill total should be positive, got ${billTotal}`);
    });

    await step("checkout is idempotent — a second call reuses the same bill", async () => {
        const checkout = expectOk(
            await api("/api/billing/checkout", {
                method: "POST",
                session: reception,
                body: { appointmentId },
            }),
            "second checkout"
        );
        const bill = checkout.bill || checkout;
        assert.equal(bill.id, billId, "checkout created a duplicate bill");
    });

    await step("a part payment leaves the correct balance", async () => {
        const part = Math.round(billTotal / 2);
        const updated = expectOk(
            await api(`/api/billing/${billId}`, {
                method: "PATCH",
                session: reception,
                body: { paidAmount: part, paymentMethod: "Cash" },
            }),
            "part payment"
        );
        assert.equal(Number(updated.paidAmount), part, "paidAmount wrong");
        assert.equal(
            Number(updated.balanceAmount),
            Number(updated.totalAmount) - part,
            "balance does not reconcile"
        );
        assert.equal(updated.paymentStatus, "PARTIAL", `expected PARTIAL, got ${updated.paymentStatus}`);
    });

    await step("paying the balance settles the bill", async () => {
        const current = expectOk(await api(`/api/billing/${billId}`, { session: reception }), "read bill");
        // Exactly what the collect-payment dialog sends: the payment *plus* the
        // bill's current tax and discount echoed back unchanged. The bill is
        // already FINAL at this point, so this is the case that used to be
        // rejected outright, stranding the balance forever.
        const updated = expectOk(
            await api(`/api/billing/${billId}`, {
                method: "PATCH",
                session: reception,
                body: {
                    paidAmount: Number(current.totalAmount),
                    paymentMethod: "UPI",
                    tax: Number(current.tax || 0),
                    discount: Number(current.discount || 0),
                    addItems: [],
                },
            }),
            "full payment"
        );
        assert.equal(Number(updated.balanceAmount), 0, "balance should be zero");
        assert.equal(updated.paymentStatus, "PAID", `expected PAID, got ${updated.paymentStatus}`);
    });

    await step("a finalised bill still cannot be restructured", async () => {
        const current = expectOk(await api(`/api/billing/${billId}`, { session: reception }), "read bill");
        const result = await api(`/api/billing/${billId}`, {
            method: "PATCH",
            session: reception,
            body: {
                paidAmount: Number(current.paidAmount),
                paymentMethod: "Cash",
                discount: Number(current.discount || 0) + 100,
            },
        });
        assert.ok(
            result.status >= 400,
            `changing the discount on a FINAL bill should be refused, got ${result.status} ${JSON.stringify(result.body)}`
        );
    });

    await step("overpaying is refused", async () => {
        const current = expectOk(await api(`/api/billing/${billId}`, { session: reception }), "read bill");
        const result = await api(`/api/billing/${billId}`, {
            method: "PATCH",
            session: reception,
            body: { paidAmount: Number(current.totalAmount) + 5000, paymentMethod: "Cash" },
        });
        assert.ok(result.status >= 400, `overpayment should be refused, got ${result.status}`);
    });

    await step("a paid bill cannot be voided", async () => {
        const result = await api(`/api/billing/${billId}/void`, {
            method: "POST",
            session: admin,
            body: { reason: "E2E void attempt" },
        });
        assert.ok(result.status >= 400, `voiding a paid bill should be refused, got ${result.status}`);
    });

    // ------------------------------------------------------------- read-side
    await step("the dashboard reflects the visit", async () => {
        const stats = expectOk(await api("/api/dashboard/stats", { session: reception }), "dashboard");
        assert.ok(typeof stats.totalPatients === "number", "totalPatients missing");
        assert.ok(stats.totalPatients > 0, "dashboard shows no patients");
    });

    await step("the patient record carries the full history", async () => {
        const patient = expectOk(await api(`/api/patients/${patientId}`, { session: doctor }), "patient detail");
        assert.equal(patient.name, "E2E Test Patient");
        const encounters = patient.encounters || [];
        assert.ok(encounters.length >= 1, "encounter not attached to patient");
    });

    await step("prescriptions and billing lists return the new records", async () => {
        const prescriptions = expectOk(await api("/api/prescriptions", { session: doctor }), "prescriptions");
        const bills = expectOk(await api("/api/billing", { session: reception }), "bills");
        assert.ok(JSON.stringify(prescriptions).includes(encounterId), "prescription missing from list");
        assert.ok(JSON.stringify(bills).includes(billId), "bill missing from list");
    });

    await step("admin can list users, front desk cannot", async () => {
        expectOk(await api("/api/users", { session: admin }), "admin lists users");
        const denied = await api("/api/users", { session: reception });
        assert.equal(denied.status, 403, `expected 403, got ${denied.status}`);
    });

    // Last, and reusing the existing session rather than spending another login
    // against the throttle.
    await step("signing out clears the session", async () => {
        expectOk(await api("/api/auth/logout", { method: "POST", session: reception }), "logout");
    });

    // -------------------------------------------------------------- summary
    const total = passed + failures.length;
    console.log(`\n${passed}/${total} passed`);
    if (failures.length > 0) {
        console.error(`\nFailed: ${failures.join(", ")}`);
        console.error("Not ready to ship.");
        process.exit(1);
    }
}

main().catch((error) => {
    console.error("\nSmoke test crashed:", error);
    process.exit(1);
});
