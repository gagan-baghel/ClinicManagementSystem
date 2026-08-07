/**
 * One-shot backfill: stamp clinicId onto documents written before the system
 * became multi-tenant.
 *
 * MongoDB has no migrations, and clinicId is a required field, so reads of
 * un-backfilled documents fail loudly. Run this once against an existing
 * database before deploying the multi-tenant build:
 *
 *   npm run db:backfill              # defaults to clinic_1
 *   CLINIC_ID=acme npm run db:backfill
 *
 * Safe to re-run: it only touches documents that have no clinicId yet.
 *
 * Uses the Mongo driver directly rather than Prisma, because Prisma refuses to
 * read documents that are missing a required field — which is exactly the state
 * this script exists to repair.
 */
import "../scripts/load-env";
import { MongoClient } from "mongodb";

const COLLECTIONS = [
    "users",
    "patients",
    "appointments",
    "encounters",
    "prescriptions",
    "bills",
    "services",
    "audit_logs",
    "realtime_events",
    "admissions",
];

async function main() {
    const url = process.env.DATABASE_URL;
    if (!url) {
        throw new Error("DATABASE_URL is not set");
    }

    const clinicId = process.env.CLINIC_ID || "clinic_1";
    const dryRun = process.argv.includes("--dry-run");

    const client = new MongoClient(url);
    await client.connect();

    try {
        const db = client.db();
        console.log(
            `${dryRun ? "[dry run] " : ""}Backfilling clinicId="${clinicId}" in ${db.databaseName}\n`
        );

        let total = 0;

        for (const name of COLLECTIONS) {
            // Both "field absent" and "field null" count as un-backfilled.
            const filter = { $or: [{ clinicId: { $exists: false } }, { clinicId: null }] };
            const collection = db.collection(name);
            const pending = await collection.countDocuments(filter);

            if (pending === 0) {
                console.log(`  ${name.padEnd(18)} up to date`);
                continue;
            }

            if (dryRun) {
                console.log(`  ${name.padEnd(18)} would update ${pending}`);
                total += pending;
                continue;
            }

            const result = await collection.updateMany(filter, { $set: { clinicId } });
            console.log(`  ${name.padEnd(18)} updated ${result.modifiedCount}`);
            total += result.modifiedCount;
        }

        console.log(`\n${dryRun ? "Would update" : "Updated"} ${total} document(s).`);

        if (!dryRun) {
            // The old schema had a global unique index on phone. Multi-tenant
            // uses a compound (clinicId, phone) index instead, and the stale one
            // would wrongly reject a phone number already used by another clinic.
            const patients = db.collection("patients");
            const indexes = await patients.indexes();
            const stale = indexes.find(
                (index) => index.unique && JSON.stringify(index.key) === JSON.stringify({ phone: 1 })
            );
            if (stale?.name) {
                await patients.dropIndex(stale.name);
                console.log(`Dropped stale global unique index "${stale.name}" on patients.phone.`);
                console.log("Run `npx prisma db push` to create the (clinicId, phone) index.");
            }
        }
    } finally {
        await client.close();
    }
}

main().catch((error) => {
    console.error("Backfill failed:", error);
    process.exit(1);
});
