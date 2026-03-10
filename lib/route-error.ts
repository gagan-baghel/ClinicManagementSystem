import { NextResponse } from "next/server";
import { isAppError } from "@/lib/app-error";

type RouteErrorRule = {
    status: number;
    codes?: string[];
    includes?: string[];
    message?: string;
};

type RouteErrorOptions = {
    context: string;
    fallbackMessage: string;
    fallbackStatus?: number;
    rules?: RouteErrorRule[];
    extraPayload?: Record<string, unknown>;
};

type ClassifiedRouteError = {
    status: number;
    message: string;
};

type ErrorLike = {
    code?: string;
    message?: string;
    meta?: {
        target?: string[] | string;
    };
};

function getErrorCode(error: unknown) {
    return typeof (error as ErrorLike | undefined)?.code === "string"
        ? (error as ErrorLike).code
        : undefined;
}

function getErrorMessage(error: unknown) {
    return typeof (error as ErrorLike | undefined)?.message === "string"
        ? (error as ErrorLike).message
        : undefined;
}

function getErrorTargets(error: unknown) {
    const target = (error as ErrorLike | undefined)?.meta?.target;
    if (Array.isArray(target)) {
        return target;
    }

    if (typeof target === "string") {
        return [target];
    }

    return [];
}

function matchesRule(error: unknown, rule: RouteErrorRule) {
    const code = getErrorCode(error);
    const message = getErrorMessage(error);
    const targets = getErrorTargets(error);
    const codeMatches = rule.codes ? Boolean(code && rule.codes.includes(code)) : true;
    const includeMatches = rule.includes
        ? Boolean(
            (message && rule.includes.some((part) => message.includes(part))) ||
            targets.some((target) => rule.includes!.some((part) => target.includes(part)))
        )
        : true;

    return codeMatches && includeMatches;
}

function classifyKnownError(error: unknown): ClassifiedRouteError | null {
    if (isAppError(error)) {
        return {
            status: error.status,
            message: error.expose ? error.message : "Request failed.",
        };
    }

    const code = getErrorCode(error);
    const message = getErrorMessage(error);

    if (code === "P2028") {
        return {
            status: 503,
            message: "System is busy processing this request. Please retry.",
        };
    }

    if (code === "P2025") {
        return {
            status: 404,
            message: message || "Requested record was not found.",
        };
    }

    if (
        code === "P2002" ||
        code === "P2034" ||
        message?.includes("Status changed by another user") ||
        message?.includes("time slot") ||
        message?.includes("already scheduled") ||
        message?.includes("active admission") ||
        message?.includes("Prescription exists") ||
        message?.includes("already exists")
    ) {
        return {
            status: 409,
            message: message || "Request conflicts with the current state.",
        };
    }

    if (
        message?.includes("not found") ||
        message?.includes("not available in your clinic") ||
        message?.includes("not available in this clinic")
    ) {
        return {
            status: 404,
            message,
        };
    }

    if (message?.includes("Forbidden") || message?.includes("forbidden")) {
        return {
            status: 403,
            message,
        };
    }

    if (
        message?.includes("Invalid") ||
        message?.includes("Missing required") ||
        message?.includes("required") ||
        message?.includes("Provide ") ||
        message?.includes("must ") ||
        message?.includes("must have") ||
        message?.includes("must contain") ||
        message?.includes("Cannot ") ||
        message?.includes("cannot ") ||
        message?.includes("can only") ||
        message?.includes("Only ") ||
        message?.includes("before ") ||
        message?.includes("working hours") ||
        message?.includes("unavailable") ||
        message?.includes("in the past") ||
        message?.includes("minute intervals") ||
        message?.includes("time format") ||
        message?.includes("does not match") ||
        message?.includes("Voided bill") ||
        message?.includes("Final bill")
    ) {
        return {
            status: 400,
            message,
        };
    }

    return null;
}

function logRouteError(context: string, error: unknown, classified: ClassifiedRouteError) {
    if (classified.status >= 500) {
        console.error(`${context}:`, error);
        return;
    }

    console.warn(`${context}: ${classified.message}`);
}

export function respondToRouteError(error: unknown, options: RouteErrorOptions) {
    for (const rule of options.rules || []) {
        if (matchesRule(error, rule)) {
            const classified = {
                status: rule.status,
                message: rule.message || getErrorMessage(error) || options.fallbackMessage,
            };
            logRouteError(options.context, error, classified);
            return NextResponse.json({ error: classified.message, ...(options.extraPayload || {}) }, { status: classified.status });
        }
    }

    const classified =
        classifyKnownError(error) ||
        ({
            status: options.fallbackStatus || 500,
            message: options.fallbackMessage,
        } satisfies ClassifiedRouteError);

    logRouteError(options.context, error, classified);
    return NextResponse.json({ error: classified.message, ...(options.extraPayload || {}) }, { status: classified.status });
}
