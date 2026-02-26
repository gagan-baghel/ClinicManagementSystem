import { PrismaClient } from '@prisma/client'

function withMongoTimeoutOptions(url: string): string {
    try {
        const parsed = new URL(url)
        const defaults: Record<string, string> = {
            serverSelectionTimeoutMS: '8000',
            connectTimeoutMS: '8000',
            socketTimeoutMS: '10000',
        }
        Object.entries(defaults).forEach(([key, value]) => {
            if (!parsed.searchParams.get(key)) {
                parsed.searchParams.set(key, value)
            }
        })
        return parsed.toString()
    } catch {
        return url
    }
}

const prismaClientSingleton = () => {
    const dbUrl = process.env.DATABASE_URL
    const options: any = {
        transactionOptions: {
            maxWait: 5000,
            timeout: 15000,
        },
    }

    if (dbUrl) {
        options.datasources = {
            db: {
                url: withMongoTimeoutOptions(dbUrl),
            },
        }
    }

    return new PrismaClient(options)
}

type PrismaClientSingleton = ReturnType<typeof prismaClientSingleton>

const globalForPrisma = globalThis as unknown as {
    prisma: PrismaClientSingleton | undefined
}

const db = globalForPrisma.prisma ?? prismaClientSingleton()

export default db

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
