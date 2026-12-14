// Workspace tasks were renamed to domains. Data saved before that keeps the old
// names: tables, columns and indexes (jarvis_tasks, task_id, idx_*_task), History
// kinds (task.*), JSON keys (taskId, undoTaskId, taskTitle) and the folder of
// Artifacts (jarvis/tasks). This moves them over once and leaves new data alone.
// A PR review job's task_prompt is a review task, not a Workspace one: it stays.

import { existsSync, renameSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";

const KEEP_COLUMNS = new Set(["task_prompt"]);

/** A snake_case name with its task tokens as domain ones: jarvis_task_prs → jarvis_domain_prs. */
export const domainSqlName = (name: string): string => name.replace(/(^|_)task(s?)(?=_|$)/g, "$1domain$2");

/** A camelCase key with its task tokens as domain ones: taskId → domainId, undoTaskId → undoDomainId. */
export const domainKey = (key: string): string =>
    key === "taskPrompt" ? key : key.replace(/^task(?=[A-Z]|s?$)/, "domain").replace(/Task(?=[A-Z]|s?$)/g, "Domain");

/** A parsed JSON value with its keys renamed (domainKey). A key already saved under its new name wins. */
export function withDomainKeys<T>(value: T): T {
    if (Array.isArray(value)) return value.map((v) => withDomainKeys(v)) as T;
    if (!value || typeof value !== "object") return value;
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>);
    for (const [k, v] of entries) if (domainKey(k) === k) out[k] = withDomainKeys(v);
    for (const [k, v] of entries) {
        const next = domainKey(k);
        if (next !== k && !(next in out)) out[next] = withDomainKeys(v);
    }
    return out as T;
}

const hasTask = (name: string): boolean => domainSqlName(name) !== name;

/** Whether the database still has a table, column or index under its task name. */
export function needsDomainMigration(db: DatabaseSync): boolean {
    const objects = db.prepare("SELECT type, name FROM sqlite_master WHERE type IN ('table','index') AND name NOT LIKE 'sqlite_%'").all() as Array<{
        type: string;
        name: string;
    }>;
    if (objects.some((o) => hasTask(o.name))) return true;
    return objects
        .filter((o) => o.type === "table")
        .some((t) => (db.prepare(`PRAGMA table_info("${t.name}")`).all() as Array<{ name: string }>).some((c) => hasTask(c.name) && !KEEP_COLUMNS.has(c.name)));
}

/**
 * Rename what was saved under task names, inside the caller's transaction. A table
 * whose new name is already taken (an older build ran after this one) is left as it is.
 */
export function migrateTasksToDomains(db: DatabaseSync): void {
    const tables = () =>
        (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as Array<{ name: string }>).map((r) => r.name);
    const names = new Set(tables());
    for (const name of [...names]) {
        const next = domainSqlName(name);
        if (next === name || names.has(next)) continue;
        db.exec(`ALTER TABLE "${name}" RENAME TO "${next}"`);
        names.delete(name);
        names.add(next);
    }
    for (const table of tables()) {
        const cols = (db.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>).map((c) => c.name);
        for (const col of cols) {
            const next = domainSqlName(col);
            if (next === col || KEEP_COLUMNS.has(col) || cols.includes(next)) continue;
            db.exec(`ALTER TABLE "${table}" RENAME COLUMN "${col}" TO "${next}"`);
        }
    }
    // SQLite can't rename an index: make it again under its new name (its SQL already names the new table and columns).
    const indexes = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL").all() as Array<{ name: string; sql: string }>;
    const indexNames = new Set(indexes.map((i) => i.name));
    for (const { name, sql } of indexes) {
        const next = domainSqlName(name);
        if (next === name) continue;
        db.exec(`DROP INDEX "${name}"`);
        if (!indexNames.has(next)) db.exec(sql.replace(name, next));
    }
    if (names.has("jarvis_events")) db.exec("UPDATE jarvis_events SET kind = 'domain.' || substr(kind, 6) WHERE kind LIKE 'task.%'");
    for (const [table, column] of [
        ["jarvis_events", "ref_json"],
        ["jarvis_todos", "source_json"],
    ] as const) {
        if (!names.has(table)) continue;
        const rows = db.prepare(`SELECT rowid AS id, ${column} AS v FROM ${table} WHERE ${column} LIKE '%ask%'`).all() as Array<{ id: number; v: string | null }>;
        const update = db.prepare(`UPDATE ${table} SET ${column} = ? WHERE rowid = ?`);
        for (const row of rows) {
            if (!row.v) continue;
            try {
                const next = JSON.stringify(withDomainKeys(JSON.parse(row.v)));
                if (next !== row.v) update.run(next, row.id);
            } catch {
                // Not JSON: nothing of ours to rename.
            }
        }
    }
}

/**
 * The folder the domains' Artifacts live in. An older build kept them in jarvis/tasks: it
 * moves to jarvis/domains the first time, and jarvis/tasks becomes a link to it, so paths
 * written down before still open. A move that fails (a file held open) keeps the old
 * folder for now and tries again on the next start.
 */
export function domainsFolder(jarvisDir: string): string {
    const next = join(jarvisDir, "domains");
    const old = join(jarvisDir, "tasks");
    if (existsSync(next) || !existsSync(old)) return next;
    try {
        renameSync(old, next);
    } catch {
        return old;
    }
    try {
        symlinkSync(next, old, "junction");
    } catch {
        // Only a convenience for old paths.
    }
    return next;
}
