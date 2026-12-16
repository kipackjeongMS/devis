import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const isWin = process.platform === "win32";

export interface AzureCliInfo {
    source: "path" | "devis" | "installer" | null;
    /** What to run: `az.cmd` from PATH, or the full path of the one found elsewhere. */
    command: string | null;
}

export function run(command: string, args: string[]): string | null {
    const result = spawnSync(command, args, { encoding: "utf8", windowsHide: true, timeout: 15_000 });
    return result.status === 0 ? result.stdout.trim() : null;
}

/** Every match for `name` on PATH, in PATH order. */
export function onPath(name: string): string[] {
    const out = run(isWin ? "where.exe" : "which", [name]);
    return out ? out.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : [];
}

/** Where Devis' setup unpacks the Azure CLI's ZIP package. */
export function devisAzureCliDir(): string {
    return join(process.env.LOCALAPPDATA || join(process.env.USERPROFILE || "", "AppData", "Local"), "Devis", "azure-cli");
}

let azureCli: AzureCliInfo | null = null;

/** The Azure CLI to run. Only a found one is remembered, so installing it later works without a restart. */
export function findAzureCli(): AzureCliInfo {
    if (azureCli) return azureCli;
    if (!isWin) {
        const found = onPath("az").length > 0;
        if (found) azureCli = { source: "path", command: "az" };
        return azureCli ?? { source: null, command: null };
    }
    if (onPath("az.cmd").length > 0) {
        azureCli = { source: "path", command: "az.cmd" };
        return azureCli;
    }
    const local = join(devisAzureCliDir(), "bin", "az.cmd");
    if (existsSync(local)) {
        azureCli = { source: "devis", command: local };
        return azureCli;
    }
    for (const root of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]]) {
        const msi = root && join(root, "Microsoft SDKs", "Azure", "CLI2", "wbin", "az.cmd");
        if (msi && existsSync(msi)) {
            azureCli = { source: "installer", command: msi };
            return azureCli;
        }
    }
    return { source: null, command: null };
}
