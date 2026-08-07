/**
 * Minimal .env loader for standalone scripts.
 *
 * Next.js loads these files itself, but scripts run under plain ts-node do not
 * get that for free. `dotenv` is not a dependency of this project and is not
 * worth adding for fifteen lines; Node's --env-file flag is not used because it
 * throws when a file is absent and does not express .env.local precedence.
 *
 * Import for side effects, before anything that reads process.env:
 *   import "./load-env";
 */
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";

// Later files win, matching Next.js precedence.
const FILES = [".env", ".env.local"];

for (const file of FILES) {
    const path = resolve(process.cwd(), file);
    if (!existsSync(path)) continue;

    for (const line of readFileSync(path, "utf8").split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;

        const separator = trimmed.indexOf("=");
        if (separator === -1) continue;

        const key = trimmed.slice(0, separator).trim();
        let value = trimmed.slice(separator + 1).trim();

        // Strip one layer of matching surrounding quotes.
        if (
            (value.startsWith('"') && value.endsWith('"') && value.length > 1) ||
            (value.startsWith("'") && value.endsWith("'") && value.length > 1)
        ) {
            value = value.slice(1, -1);
        }

        // A real environment variable always beats a file.
        if (process.env[key] === undefined) {
            process.env[key] = value;
        }
    }
}
