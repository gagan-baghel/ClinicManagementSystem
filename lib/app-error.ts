export class AppError extends Error {
    status: number;
    code?: string;
    expose: boolean;

    constructor(message: string, status = 400, code?: string, options?: { expose?: boolean }) {
        super(message);
        this.name = "AppError";
        this.status = status;
        this.code = code;
        this.expose = options?.expose ?? status < 500;
    }
}

export function isAppError(error: unknown): error is AppError {
    return error instanceof AppError;
}
