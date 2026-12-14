/** Devis' own settings: its data paths (`ADO_PR_OPS_DB_PATH` and the rest), its switches, and Electron's Node mode. */
const APP_SETTING = /^(ADO_PR_OPS_|DEVIS_|ELECTRON_)/i;

/**
 * This process's environment without Devis' own settings, for what the service starts that runs
 * other code: the Copilot runtime (and so a worker's shell commands), Open in terminal, a worker's
 * editor, and the ship checks. A harness or a build run from any of them must open its own data,
 * never the running app's.
 */
export function outsideEnv(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(env)) {
        if (typeof value === "string" && !APP_SETTING.test(key)) out[key] = value;
    }
    return out;
}
