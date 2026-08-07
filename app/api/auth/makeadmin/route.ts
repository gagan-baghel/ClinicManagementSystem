import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import * as bcrypt from "bcryptjs";
import { z } from "zod";
import { requirePermission, getClientIp, getUserAgent } from "@/lib/rbac";
import { respondToRouteError } from "@/lib/route-error";
import { consumeRateLimit } from "@/lib/rate-limit";
import { withoutTenantScope } from "@/lib/tenant-context";

const makeAdminSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  email: z.string().trim().toLowerCase().email("Invalid email address"),
  password: z.string().min(8, "Password must be at least 8 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one number"),
  clinicId: z.string().trim().optional(),
  bootstrapToken: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    // Whether *any* clinic has an admin yet decides if bootstrap is allowed,
    // so this count is intentionally global.
    const activeAdminCount = await withoutTenantScope(() =>
      db.user.count({ where: { role: "admin", isActive: true } })
    );
    const clientIp = getClientIp(request);

    // Rate limit: 1 request per minute per IP
    const throttle = await consumeRateLimit(`makeadmin:${clientIp}`, 1, 60_000);
    if (throttle.limited) {
      return NextResponse.json(
        { error: "Too many requests. Please wait before retrying admin setup." },
        { status: 429, headers: { "Retry-After": String(throttle.retryAfterSeconds) } }
      );
    }

    // If admins already exist, caller must be an authenticated admin
    if (activeAdminCount > 0) {
      const authResult = await requirePermission(request, "settings:write");
      if (!authResult.authorized) {
        return authResult.response;
      }
    }

    const body = await request.json();
    const parsed = makeAdminSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: parsed.error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })),
        },
        { status: 400 }
      );
    }

    const { name, email, password, clinicId, bootstrapToken } = parsed.data;

    // Bootstrap token is always required when no admins exist — in ALL environments
    if (activeAdminCount === 0) {
      const bootstrapSecret = process.env.ADMIN_BOOTSTRAP_TOKEN;
      const providedToken =
        request.headers.get("x-admin-bootstrap-token") ||
        bootstrapToken ||
        "";

      if (!bootstrapSecret) {
        return NextResponse.json(
          { error: "Admin bootstrap is disabled. Set ADMIN_BOOTSTRAP_TOKEN in your environment to enable it." },
          { status: 403 }
        );
      }

      if (providedToken !== bootstrapSecret) {
        return NextResponse.json(
          { error: "Invalid admin bootstrap token" },
          { status: 403 }
        );
      }
    }

    // Provisioning a clinic's first admin is inherently a cross-tenant action:
    // there is no clinic in scope yet, and the email uniqueness check must span
    // every clinic. clinicId is set explicitly on both writes below.
    const { created } = await withoutTenantScope(async () => {
      const existing = await db.user.findUnique({ where: { email } });
      if (existing) {
        return { created: null };
      }

      const resolvedClinicId = clinicId || "clinic_1";
      const hashedPassword = await bcrypt.hash(password, 10);
      const newAdmin = await db.user.create({
        data: {
          name,
          email,
          password: hashedPassword,
          role: "admin",
          clinicId: resolvedClinicId,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          clinicId: true,
        },
      });

      await db.auditLog.create({
        data: {
          clinicId: newAdmin.clinicId,
          userId: newAdmin.id,
          action: "CREATE",
          entityType: "User",
          entityId: newAdmin.id,
          changes: {
            after: {
              role: "admin",
              bootstrap: activeAdminCount === 0,
            },
          },
          ipAddress: clientIp,
          userAgent: getUserAgent(request),
        },
      });

      return { created: newAdmin };
    });

    if (!created) {
      return NextResponse.json({ error: "Email already registered" }, { status: 400 });
    }

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (error) {
    return respondToRouteError(error, {
      context: "Make admin error",
      fallbackMessage: "Internal Server Error",
    });
  }
}
