/**
 * Structured logging.
 *
 * Emits single-line JSON so hosted log drains (Vercel, CloudWatch, Datadog)
 * parse it into queryable fields instead of opaque strings. No dependency and
 * no vendor SDK — if you later add one, wire it here and every call site
 * benefits without changing.
 */
type LogLevel = "info" | "warn" | "error";

type LogContext = Record<string, unknown>;

/** Keys whose values must never reach logs. */
const REDACTED_KEYS = new Set([
    "password",
    "newPassword",
    "currentPassword",
    "token",
    "bootstrapToken",
    "apiKey",
    "encryptedApiKey",
    "authorization",
    "cookie",
    "session",
]);

function redact(context: LogContext): LogContext {
    const safe: LogContext = {};
    for (const [key, value] of Object.entries(context)) {
        safe[key] = REDACTED_KEYS.has(key) ? "[redacted]" : value;
    }
    return safe;
}

function emit(level: LogLevel, event: string, context: LogContext = {}) {
    const line = JSON.stringify({
        level,
        event,
        at: new Date().toISOString(),
        ...redact(context),
    });

    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    else console.log(line);
}

export function logInfo(event: string, context?: LogContext) {
    emit("info", event, context);
}

export function logWarn(event: string, context?: LogContext) {
    emit("warn", event, context);
}

/**
 * Log an error with its message and stack flattened into the record. Accepts
 * `unknown` because that is what a catch block actually gives you.
 */
export function logError(event: string, error: unknown, context?: LogContext) {
    emit("error", event, {
        ...context,
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
    });
}
