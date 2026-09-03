import { PrismaClient } from '@prisma/client'
import * as bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

const CLINIC_ID = 'clinic_1'

/**
 * This script wipes every table before reseeding, and creates staff logins.
 * Running it against a production database would destroy live clinic data and
 * leave known-password admin accounts on a public deployment, so it refuses to
 * run there. Set ALLOW_DESTRUCTIVE_SEED=yes only for a deliberate reset.
 */
function assertNotProduction() {
    const isProd =
        process.env.NODE_ENV === 'production' ||
        process.env.VERCEL_ENV === 'production'
    if (isProd && process.env.ALLOW_DESTRUCTIVE_SEED !== 'yes') {
        throw new Error(
            'Refusing to seed: this deletes all data and creates staff accounts. ' +
            'Set ALLOW_DESTRUCTIVE_SEED=yes to override.'
        )
    }
}

/**
 * Seed passwords come from the environment. The fallbacks are for local
 * development only - the production guard above stops them ever reaching a
 * deployed database.
 */
function seedPassword(envVar: string, devDefault: string): string {
    return process.env[envVar] || devDefault
}

async function main() {
    assertNotProduction()

    console.log('Seeding database...')

    // Clean up existing data
    console.log('Cleaning up existing data...')
    await prisma.prescriptionItem.deleteMany()
    await prisma.prescription.deleteMany()
    await prisma.encounter.deleteMany()
    await prisma.billItem.deleteMany()
    await prisma.bill.deleteMany()
    await prisma.admissionUpdate.deleteMany()
    await prisma.admission.deleteMany()
    await prisma.aiConfig.deleteMany()
    await prisma.appointment.deleteMany()
    await prisma.patient.deleteMany()
    await prisma.auditLog.deleteMany()
    await prisma.service.deleteMany()
    await prisma.user.deleteMany()

    // Hash passwords
    const adminPassword = await bcrypt.hash(seedPassword('SEED_ADMIN_PASSWORD', 'Admin@123'), 10)
    const doctorPassword = await bcrypt.hash(seedPassword('SEED_DOCTOR_PASSWORD', 'Doctor@123'), 10)
    const receptionistPassword = await bcrypt.hash(seedPassword('SEED_RECEPTIONIST_PASSWORD', 'Reception@123'), 10)

    // Create Users
    console.log('Creating users...')
    const admin = await prisma.user.create({
        data: {
            name: 'System Admin',
            email: 'admin@mediflow.com',
            password: adminPassword,
            role: 'admin',
            clinicId: 'clinic_1',
            isActive: true,
            lastLoginAt: new Date()
        }
    })

    const doctor = await prisma.user.create({
        data: {
            name: 'Dr. Smith',
            email: 'doctor@mediflow.com',
            password: doctorPassword,
            role: 'doctor',
            clinicId: 'clinic_1',
            isActive: true,
            lastLoginAt: new Date()
        }
    })

    const receptionist = await prisma.user.create({
        data: {
            name: 'Sarah Johnson',
            email: 'reception@mediflow.com',
            password: receptionistPassword,
            role: 'receptionist',
            clinicId: 'clinic_1',
            isActive: true
        }
    })

    const doctor2 = await prisma.user.create({
        data: {
            name: 'Dr. Jones',
            email: 'doctor2@mediflow.com',
            password: doctorPassword,
            role: 'doctor',
            clinicId: 'clinic_1',
            isActive: true,
            lastLoginAt: new Date()
        }
    })

    console.log(`Created users: ${admin.name}, ${doctor.name}, ${doctor2.name}, ${receptionist.name}`)

    // Create Patients
    console.log('Creating patients...')
    const patient1 = await prisma.patient.create({
        data: {
            clinicId: CLINIC_ID,
            name: "John Doe",
            age: 45,
            gender: "Male",
            phone: "+1 234 567 8900",
            status: "Active",
            lastVisit: new Date("2024-03-10"),
            address: "123 Main St, New York, NY 10001",
            bloodGroup: "O+",
            allergies: ["Peanuts", "Penicillin"],
            emergencyContact: {
                name: "Jane Doe",
                phone: "+1 234 567 8901",
                relationship: "Spouse"
            }
        }
    })

    const patient2 = await prisma.patient.create({
        data: {
            clinicId: CLINIC_ID,
            name: "Jane Smith",
            age: 32,
            gender: "Female",
            phone: "+1 234 567 8901",
            status: "Active",
            lastVisit: new Date("2024-03-12"),
            address: "456 Oak Ave, Brooklyn, NY 11201",
            bloodGroup: "A+",
            allergies: [],
            emergencyContact: {
                name: "Robert Smith",
                phone: "+1 234 567 8902",
                relationship: "Father"
            }
        }
    })

    const patient3 = await prisma.patient.create({
        data: {
            clinicId: CLINIC_ID,
            name: "Michael Brown",
            age: 28,
            gender: "Male",
            phone: "+1 234 567 8902",
            status: "Active",
            lastVisit: new Date(),
            address: "789 Pine Rd, Queens, NY 11354",
            bloodGroup: "B+",
            allergies: ["Sulfa drugs"]
        }
    })

    console.log(`Created patients: ${patient1.name}, ${patient2.name}, ${patient3.name}`)

    // Create Services
    console.log('Creating services...')
    await prisma.service.createMany({
        data: [
            { clinicId: CLINIC_ID, name: "General Consultation", price: 500, active: true },
            { clinicId: CLINIC_ID, name: "Follow-up Visit", price: 300, active: true },
            { clinicId: CLINIC_ID, name: "General Checkup", price: 400, active: true },
            { clinicId: CLINIC_ID, name: "Blood Test", price: 800, active: true },
            { clinicId: CLINIC_ID, name: "X-Ray", price: 1500, active: true },
            { clinicId: CLINIC_ID, name: "ECG", price: 600, active: true },
        ]
    })

    // Create Appointments
    console.log('Creating appointments...')
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const appointment1 = await prisma.appointment.create({
        data: {
            clinicId: CLINIC_ID,
            date: today,
            time: "09:00 AM",
            status: "Completed",
            type: "Check-up",
            reason: "Annual physical examination",
            patientId: patient1.id,
            doctorId: doctor.id,
            priority: "Normal",
            checkInTime: new Date(today.getTime() + 8 * 60 * 60 * 1000), // 8 AM
            completedAt: new Date(today.getTime() + 9 * 60 * 60 * 1000) // 9 AM
        }
    })

    const appointment2 = await prisma.appointment.create({
        data: {
            clinicId: CLINIC_ID,
            date: today,
            time: "10:30 AM",
            status: "InQueue",
            type: "Consultation",
            reason: "Fever and headache",
            patientId: patient2.id,
            doctorId: doctor.id,
            priority: "Urgent",
            checkInTime: new Date(today.getTime() + 10 * 60 * 60 * 1000) // 10 AM
        }
    })

    const appointment3 = await prisma.appointment.create({
        data: {
            clinicId: CLINIC_ID,
            date: new Date(today.getTime() + 24 * 60 * 60 * 1000), // Tomorrow
            time: "02:00 PM",
            status: "Scheduled",
            type: "Follow-up",
            reason: "Follow-up for diabetes management",
            patientId: patient3.id,
            doctorId: doctor.id,
            priority: "Normal"
        }
    })

    console.log('Created appointments')

    // Create Encounter for completed appointment
    console.log('Creating encounters...')
    const encounter1 = await prisma.encounter.create({
        data: {
            clinicId: CLINIC_ID,
            encounterDate: new Date(today.getTime() + 8.5 * 60 * 60 * 1000),
            chiefComplaint: "Annual physical examination",
            vitalSigns: {
                bp: "120/80",
                heartRate: 72,
                temperature: 98.6,
                weight: 75,
                height: 175,
                spo2: 98
            },
            examination: "General physical examination - all systems normal",
            diagnosis: "Healthy - no significant findings",
            treatment: "Continue current lifestyle, regular exercise recommended",
            notes: "Patient in good health. Advised to maintain healthy diet and exercise routine.",
            status: "Completed",
            appointmentId: appointment1.id,
            patientId: patient1.id,
            doctorId: doctor.id
        }
    })

    // Create Prescription for the encounter
    console.log('Creating prescriptions...')
    const prescription1 = await prisma.prescription.create({
        data: {
            clinicId: CLINIC_ID,
            diagnosis: "Healthy - no significant findings",
            instructions: "Maintain healthy lifestyle. Take multivitamin daily.",
            pharmacyNotes: "Generic brands acceptable",
            followUpDate: new Date(today.getTime() + 365 * 24 * 60 * 60 * 1000), // 1 year
            encounterId: encounter1.id,
            doctorId: doctor.id,
            patientId: patient1.id,
            items: {
                create: [
                    {
                        medicine: "Multivitamin",
                        dosage: "1 tablet",
                        frequency: "Once daily",
                        duration: "30 days"
                    }
                ]
            }
        }
    })

    console.log('Created encounter and prescription')

    console.log('Creating admissions...')
    const admission1 = await prisma.admission.create({
        data: {
            patientId: patient2.id,
            doctorId: doctor.id,
            admittedById: receptionist.id,
            clinicId: 'clinic_1',
            status: 'UnderObservation',
            severity: 'Moderate',
            reason: 'Persistent fever, headache, and dehydration risk',
            symptoms: ['Fever', 'Headache', 'Fatigue', 'Reduced oral intake'],
            roomNumber: '201',
            bedNumber: 'B',
            monitoringFrequency: 'Every 4 hours',
            nextCheckupAt: new Date(today.getTime() + 12 * 60 * 60 * 1000),
            followUpDate: new Date(today.getTime() + 2 * 24 * 60 * 60 * 1000),
            scheduledProcedure: 'CBC and hydration review',
            carePlan: 'Observe temperature trend, maintain fluids, review test response.',
            latestHealthUpdate: 'Patient remains febrile but stable. Monitoring intake and headache severity.',
            latestDoctorNotes: 'Reassess if fever persists after hydration and initial medication.',
            latestTestsSummary: 'Pending CBC and inflammatory markers.',
            latestVitals: {
                bp: '110/70',
                heartRate: 96,
                temperature: 100.8,
                spo2: 98
            }
        }
    })

    await prisma.admissionUpdate.createMany({
        data: [
            {
                admissionId: admission1.id,
                authorId: receptionist.id,
                authorRole: 'receptionist',
                noteType: 'MONITORING',
                summary: 'Initial admission completed. Baseline vitals entered and patient placed under observation.',
                vitals: {
                    bp: '110/70',
                    heartRate: 96,
                    temperature: 100.8,
                    spo2: 98
                },
                status: 'Admitted',
                severity: 'Moderate',
                createdAt: new Date(today.getTime() + 10.25 * 60 * 60 * 1000)
            },
            {
                admissionId: admission1.id,
                authorId: doctor.id,
                authorRole: 'doctor',
                noteType: 'FOLLOW_UP',
                summary: 'Continue hydration and monitor for worsening headache or sustained fever above 101F.',
                scheduledProcedure: 'CBC and hydration review',
                status: 'UnderObservation',
                severity: 'Moderate',
                nextCheckupAt: new Date(today.getTime() + 12 * 60 * 60 * 1000),
                followUpDate: new Date(today.getTime() + 2 * 24 * 60 * 60 * 1000),
                createdAt: new Date(today.getTime() + 11 * 60 * 60 * 1000)
            }
        ]
    })

    console.log('Created admissions')

    // Create Bills
    console.log('Creating bills...')
    const bill1 = await prisma.bill.create({
        data: {
            clinicId: CLINIC_ID,
            subtotal: 500,
            tax: 90, // 18% GST
            discount: 50,
            totalAmount: 540,
            paidAmount: 540,
            balanceAmount: 0,
            status: "Paid",
            paymentMethod: "Cash",
            paidAt: new Date(today.getTime() + 9.5 * 60 * 60 * 1000),
            patientId: patient1.id,
            encounterId: encounter1.id,
            items: {
                create: [
                    {
                        description: "General Consultation",
                        amount: 500
                    }
                ]
            }
        }
    })

    const bill2 = await prisma.bill.create({
        data: {
            clinicId: CLINIC_ID,
            subtotal: 1300,
            tax: 234, // 18% GST
            discount: 0,
            totalAmount: 1534,
            paidAmount: 1000,
            balanceAmount: 534,
            status: "PartiallyPaid",
            paymentMethod: "Card",
            patientId: patient2.id,
            items: {
                create: [
                    {
                        description: "General Consultation",
                        amount: 500
                    },
                    {
                        description: "Blood Test",
                        amount: 800
                    }
                ]
            }
        }
    })

    console.log('Created bills')

    // Create Audit Logs
    console.log('Creating audit logs...')
    await prisma.auditLog.createMany({
        data: [
            {
                clinicId: CLINIC_ID,
                userId: doctor.id,
                action: "LOGIN",
                entityType: "User",
                entityId: doctor.id,
                ipAddress: "192.168.1.100",
                userAgent: "Mozilla/5.0",
                createdAt: new Date(today.getTime() + 8 * 60 * 60 * 1000)
            },
            {
                clinicId: CLINIC_ID,
                userId: doctor.id,
                action: "CREATE",
                entityType: "Encounter",
                entityId: encounter1.id,
                changes: {
                    after: {
                        chiefComplaint: "Annual physical examination",
                        diagnosis: "Healthy - no significant findings"
                    }
                },
                ipAddress: "192.168.1.100",
                userAgent: "Mozilla/5.0",
                createdAt: new Date(today.getTime() + 8.5 * 60 * 60 * 1000)
            },
            {
                clinicId: CLINIC_ID,
                userId: doctor.id,
                action: "CREATE",
                entityType: "Prescription",
                entityId: prescription1.id,
                changes: {
                    after: {
                        diagnosis: "Healthy - no significant findings",
                        medicineCount: 1
                    }
                },
                ipAddress: "192.168.1.100",
                userAgent: "Mozilla/5.0",
                createdAt: new Date(today.getTime() + 9 * 60 * 60 * 1000)
            },
            {
                clinicId: CLINIC_ID,
                userId: receptionist.id,
                action: "CREATE",
                entityType: "Bill",
                entityId: bill1.id,
                changes: {
                    after: {
                        totalAmount: 540,
                        status: "Paid"
                    }
                },
                ipAddress: "192.168.1.101",
                userAgent: "Mozilla/5.0",
                createdAt: new Date(today.getTime() + 9.5 * 60 * 60 * 1000)
            }
        ]
    })

    console.log('Created audit logs')
    console.log('Seeding completed successfully!')
}

main()
    .then(async () => {
        await prisma.$disconnect()
    })
    .catch(async (e) => {
        console.error(e)
        await prisma.$disconnect()
        process.exit(1)
    })
