import { PrismaClient } from '@prisma/client'
import type { ITXClientDenyList } from '@prisma/client/runtime/library'
import { requireClinicId } from './tenant-context'
import { TENANT_MODELS, applyTenantScope } from './tenant-scope'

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

    return new PrismaClient(options).$extends({
        name: 'tenant-scope',
        query: {
            $allModels: {
                async $allOperations({ model, operation, args, query }) {
                    if (!TENANT_MODELS.has(model)) {
                        return query(args)
                    }

                    // Throws when a tenant model is touched with no request
                    // context; returns null inside withoutTenantScope().
                    const clinicId = requireClinicId(model, operation)
                    if (clinicId === null) {
                        return query(args)
                    }

                    return query(applyTenantScope(model, operation, args, clinicId) as typeof args)
                },
            },
        },
    })
}

type PrismaClientSingleton = ReturnType<typeof prismaClientSingleton>

const globalForPrisma = globalThis as unknown as {
    prisma: PrismaClientSingleton | undefined
}

const db = globalForPrisma.prisma ?? prismaClientSingleton()

/**
 * Accepts either the client or an interactive transaction client. Both carry
 * the tenant extension, so a service helper written against this type is
 * scoped whether or not it runs inside a transaction.
 */
export type DbExecutor = Omit<typeof db, ITXClientDenyList>

export default db

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
