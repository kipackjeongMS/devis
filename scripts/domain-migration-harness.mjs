// Data saved before tasks were renamed domains moves over on the first start: the database's
// tables, columns, indexes, History kinds and JSON keys, the Artifacts folder, Settings' folder
// and the ships record. Run after the backend build: node scripts/domain-migration-harness.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = mkdtempSync(join(tmpdir(), "domain-migration-"));
const dbPath = join(root, "data", "reviews.db");
const jarvis = join(root, "jarvis");
process.env.ADO_PR_OPS_DB_PATH = dbPath;
process.env.ADO_PR_OPS_JARVIS_DIR = jarvis;
process.env.ADO_PR_OPS_CONFIG_PATH = join(root, "config.json");

const m = await import("../domain-migration.mjs");

// An older build's tables, as it made them.
const LEGACY = `
CREATE TABLE jarvis_tasks (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, org TEXT, project TEXT, wi_id INTEGER, wi_type TEXT, wi_state TEXT, wi_url TEXT,
    parent_id INTEGER, parent_type TEXT, parent_title TEXT, status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL, done_at TEXT, removing_at TEXT, description TEXT NOT NULL DEFAULT '', folder TEXT, kind TEXT,
    workers_started INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX idx_jarvis_tasks_work_item ON jarvis_tasks(lower(org), wi_id) WHERE wi_id IS NOT NULL;
CREATE TABLE jarvis_workers (
    session_id TEXT PRIMARY KEY, task_id TEXT NOT NULL, label TEXT NOT NULL, cwd TEXT NOT NULL, model TEXT, state TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '', auto_approve INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    effort TEXT, state_at TEXT, agent_mode TEXT);
CREATE INDEX idx_jarvis_workers_task ON jarvis_workers(task_id);
CREATE TABLE jarvis_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, kind TEXT NOT NULL, task_id TEXT, session_id TEXT, ref_json TEXT, text TEXT NOT NULL);
CREATE TABLE jarvis_status (
    id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL, at TEXT NOT NULL, author TEXT NOT NULL, session_id TEXT, text TEXT NOT NULL);
CREATE INDEX idx_jarvis_status_task ON jarvis_status(task_id, id);
CREATE TABLE jarvis_todos (
    id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, position REAL NOT NULL, author TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, done_at TEXT, source_key TEXT, source_json TEXT,
    source_settled INTEGER NOT NULL DEFAULT 0, done_note TEXT, parent_id INTEGER, due TEXT, priority INTEGER NOT NULL DEFAULT 0, task_id TEXT);
CREATE INDEX idx_jarvis_todos_task ON jarvis_todos(task_id) WHERE task_id IS NOT NULL;
CREATE TABLE jarvis_task_prs (
    task_id TEXT NOT NULL, org TEXT NOT NULL, pr_id INTEGER NOT NULL, source TEXT NOT NULL, in_workitem INTEGER NOT NULL DEFAULT 0,
    linked_at TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, snapshot_json TEXT, checks_json TEXT, unresolved INTEGER,
    refreshed_at TEXT, error TEXT, PRIMARY KEY (task_id, org, pr_id));
CREATE TABLE jarvis_validation_chains (
    chain_id TEXT PRIMARY KEY, task_id TEXT NOT NULL, purpose TEXT NOT NULL DEFAULT '', concurrency TEXT NOT NULL DEFAULT 'auto',
    workers_may_run INTEGER NOT NULL DEFAULT 0, notify_worker INTEGER NOT NULL DEFAULT 1, rerun_on_commit INTEGER NOT NULL DEFAULT 0,
    evidence_json TEXT, accepted_at TEXT, accepted_by TEXT, acked_json TEXT, commits_json TEXT, queue_json TEXT,
    position REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX idx_validation_chains_task ON jarvis_validation_chains(task_id);
CREATE TABLE pipeline_chains (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, graph_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, owner_task_id TEXT);
CREATE INDEX idx_pipeline_chains_owner ON pipeline_chains(owner_task_id);
CREATE TABLE review_jobs (
    run_id TEXT PRIMARY KEY, pr_id TEXT NOT NULL, org TEXT NOT NULL, project TEXT NOT NULL, repo TEXT NOT NULL, repo_id TEXT NOT NULL,
    title TEXT NOT NULL, task_prompt TEXT, target_canvas_instance_id TEXT NOT NULL, dispatcher_session_id TEXT NOT NULL,
    dispatcher_canvas_instance_id TEXT NOT NULL, review_model TEXT, status TEXT NOT NULL, batch_id TEXT, app_session_id TEXT,
    error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
`;

const names = (db) => db.prepare("SELECT name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
const columns = (db, table) => db.prepare(`PRAGMA table_info("${table}")`).all().map((c) => c.name);
const schemaOf = (db) => db.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY name").all().map((r) => `${r.type} ${r.name} ${r.sql}`).join("\n");

try {
    // ---- the names ----
    assert.equal(m.domainSqlName("jarvis_tasks"), "jarvis_domains");
    assert.equal(m.domainSqlName("jarvis_task_prs"), "jarvis_domain_prs");
    assert.equal(m.domainSqlName("owner_task_id"), "owner_domain_id");
    assert.equal(m.domainSqlName("idx_jarvis_status_task"), "idx_jarvis_status_domain");
    assert.equal(m.domainSqlName("subtasks"), "subtasks", "only whole tokens");
    assert.equal(m.domainSqlName("taskbar_id"), "taskbar_id");
    assert.equal(m.domainKey("taskId"), "domainId");
    assert.equal(m.domainKey("undoTaskId"), "undoDomainId");
    assert.equal(m.domainKey("taskTitle"), "domainTitle");
    assert.equal(m.domainKey("tasks"), "domains");
    assert.equal(m.domainKey("taskPrompt"), "taskPrompt", "a review task's prompt isn't a domain's");
    assert.equal(m.domainKey("multitasking"), "multitasking");
    assert.deepEqual(m.withDomainKeys({ taskId: "a", nested: [{ taskTitle: "t" }], ship: 1 }), { nested: [{ domainTitle: "t" }], ship: 1, domainId: "a" });
    assert.deepEqual(m.withDomainKeys({ domainId: "new", taskId: "old" }), { domainId: "new" }, "a key already under its new name wins");
    assert.equal(m.withDomainKeys(null), null);

    // ---- an older build's data ----
    const id = randomUUID();
    const done = randomUUID();
    const at = new Date().toISOString();
    mkdirSync(join(root, "data"), { recursive: true });
    {
        const db = new DatabaseSync(dbPath);
        db.exec(LEGACY);
        const task = db.prepare("INSERT INTO jarvis_tasks (id, title, org, wi_id, status, created_at, updated_at, done_at, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
        task.run(id, "Fix the banner", "contoso", 42, "open", at, at, null, "The banner is wrong.");
        task.run(done, "Old work", null, null, "done", at, at, at, "");
        db.prepare("INSERT INTO jarvis_workers (session_id, task_id, label, cwd, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
            "s-1", id, "fix-the-banner-worker-1", root, "idle", at, at,
        );
        const event = db.prepare("INSERT INTO jarvis_events (at, kind, task_id, session_id, ref_json, text) VALUES (?, ?, ?, ?, ?, ?)");
        event.run(at, "task.created", id, null, JSON.stringify({ taskId: id, wi: 42 }), "Domain made");
        event.run(at, "task.done", done, null, null, "Old work done");
        event.run(at, "worker.started", id, "s-1", JSON.stringify({ note: "nothing to rename" }), "Started");
        db.prepare("INSERT INTO jarvis_status (task_id, at, author, text) VALUES (?, ?, ?, ?)").run(id, at, "fix-the-banner-worker-1", "Halfway");
        db.prepare("INSERT INTO jarvis_todos (text, position, author, created_at, updated_at, source_key, source_json, task_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
            "Answer the worker",
            1,
            "Devis",
            at,
            at,
            `need:ask:${id}`,
            JSON.stringify({ taskId: id, taskTitle: "Fix the banner", who: "fix-the-banner-worker-1" }),
            id,
        );
        db.prepare("INSERT INTO jarvis_task_prs (task_id, org, pr_id, source, linked_at) VALUES (?, ?, ?, ?, ?)").run(id, "contoso", 7, "worker", at);
        db.prepare("INSERT INTO jarvis_validation_chains (chain_id, task_id, created_at, updated_at) VALUES (?, ?, ?, ?)").run("c-1", id, at, at);
        db.prepare("INSERT INTO pipeline_chains (id, name, graph_json, created_at, updated_at, owner_task_id) VALUES (?, ?, ?, ?, ?, ?)").run(
            "c-1", "Checks", "{}", at, at, id,
        );
        db.prepare(
            "INSERT INTO review_jobs (run_id, pr_id, org, project, repo, repo_id, title, task_prompt, target_canvas_instance_id, dispatcher_session_id, dispatcher_canvas_instance_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ).run("r-1", "7", "contoso", "p", "repo", "repo-id", "A PR", "Review it", "t", "d", "dc", "queued", at, at);
        assert.equal(m.needsDomainMigration(db), true);
        db.close();
    }
    const artifacts = join(jarvis, "tasks", id, "artifacts");
    mkdirSync(artifacts, { recursive: true });
    writeFileSync(join(artifacts, "note.md"), "# Fix the banner\n\nOld notes.\n");
    writeFileSync(join(artifacts, "design.md"), "# Design\n");
    writeFileSync(process.env.ADO_PR_OPS_CONFIG_PATH, JSON.stringify({ organizations: ["contoso"], taskRoot: "C:\\Work" }));
    mkdirSync(join(jarvis, "devis"), { recursive: true });
    writeFileSync(
        join(jarvis, "devis", "ships.json"),
        JSON.stringify({ ships: [{ n: 1, title: "Fix the banner", taskId: id, undoTaskId: done, sessionId: "s-1", revertedBy: null }] }),
    );
    writeFileSync(join(jarvis, "devis", "ship-queue.json"), JSON.stringify({ queue: [{ title: "Queued", taskId: id, sessionId: "s-1" }] }));

    // ---- the first start ----
    const store = await import("../jarvis-store.mjs");
    const notes = await import("../jarvis-notes.mjs");
    const { closeDb, ensureDb } = await import("../store.mjs");
    const config = await import("../config.mjs");
    const devis = await import("../devis-self.mjs");

    const domains = await store.listDomains(new Date(0).toISOString());
    const domain = domains.find((d) => d.id === id);
    assert.ok(domain, "the task is a domain");
    assert.equal(domain.title, "Fix the banner");
    assert.equal(domain.description, "The banner is wrong.");
    assert.equal(domain.workItem?.id, 42);
    assert.equal(domains.find((d) => d.id === done)?.status, "done");

    const db = await ensureDb();
    for (const name of names(db)) assert.equal(m.domainSqlName(name), name, `${name} is renamed`);
    for (const table of names(db).filter((n) => !n.startsWith("idx_"))) {
        for (const col of columns(db, table)) if (col !== "task_prompt") assert.equal(m.domainSqlName(col), col, `${table}.${col} is renamed`);
    }
    assert.ok(columns(db, "review_jobs").includes("task_prompt"), "a review job keeps its task_prompt");
    assert.equal(db.prepare("SELECT task_prompt FROM review_jobs").get().task_prompt, "Review it");
    assert.equal(db.prepare("SELECT owner_domain_id FROM pipeline_chains").get().owner_domain_id, id);
    for (const index of ["idx_jarvis_domains_work_item", "idx_jarvis_workers_domain", "idx_jarvis_status_domain", "idx_jarvis_todos_domain", "idx_validation_chains_domain", "idx_pipeline_chains_owner"]) {
        assert.ok(names(db).includes(index), `${index} is there`);
    }
    assert.throws(
        () => db.prepare("INSERT INTO jarvis_domains (id, title, org, wi_id, created_at, updated_at) VALUES ('x', 'Again', 'CONTOSO', 42, ?, ?)").run(at, at),
        /UNIQUE/,
        "the work item index still holds",
    );
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM jarvis_domain_prs WHERE domain_id = ?").get(id).n, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM jarvis_validation_chains WHERE domain_id = ?").get(id).n, 1);

    const events = await store.listEvents({ domainId: id });
    assert.deepEqual(events.map((e) => e.kind).sort(), ["domain.created", "worker.started"]);
    assert.deepEqual(events.find((e) => e.kind === "domain.created").ref, { domainId: id, wi: 42 });
    assert.equal((await store.listEvents({ kinds: ["domain.done"] })).length, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM jarvis_events WHERE kind LIKE 'task.%'").get().n, 0);

    const todo = (await notes.listTodos()).find((t) => t.text === "Answer the worker");
    assert.equal(todo.domainId, id);
    assert.equal(todo.source.domainId, id);
    assert.equal(todo.source.domainTitle, "Fix the banner");
    assert.equal((await store.listStatuses({ domainId: id })).length, 1);

    const backup = join(root, "data", "reviews.pre-domains.db");
    assert.ok(existsSync(backup), "the database is copied before it changes");
    {
        const copy = new DatabaseSync(backup, { readOnly: true });
        assert.ok(names(copy).includes("jarvis_tasks"), "the copy is the old one");
        copy.close();
    }

    // The Artifacts folder moved, with a link where it was.
    assert.ok(existsSync(join(jarvis, "domains", id, "artifacts", "note.md")));
    assert.equal(store.notePath(id), join(jarvis, "domains", id, "artifacts", "note.md"));
    assert.match(await store.readNote(id), /Old notes\./);
    const design = await store.artifactFile(id, "design.md");
    assert.equal(design.path, join(jarvis, "domains", id, "artifacts", "design.md"));
    assert.ok(lstatSync(join(jarvis, "tasks")).isSymbolicLink(), "jarvis/tasks is only a link now");
    assert.ok(existsSync(join(jarvis, "tasks", id, "artifacts", "design.md")), "an old path still opens");

    // Settings and the ships.
    assert.equal((await config.readConfig()).domainRoot, "C:\\Work");
    const saved = await config.writeConfig({ organizations: ["contoso"] });
    assert.equal(saved.domainRoot, "C:\\Work", "a save that leaves it out keeps the old folder");
    const raw = JSON.parse(readFileSync(process.env.ADO_PR_OPS_CONFIG_PATH, "utf8"));
    assert.equal(raw.domainRoot, "C:\\Work");
    assert.equal("taskRoot" in raw, false);
    const [ship] = devis.listShips();
    assert.equal(ship.domainId, id);
    assert.equal(ship.undoDomainId, done);
    assert.equal("taskId" in ship, false);
    assert.equal(devis.listQueuedShips()[0].domainId, id);

    // ---- again: nothing left to do ----
    assert.equal(m.needsDomainMigration(db), false);
    const before = schemaOf(db);
    db.exec("BEGIN");
    m.migrateTasksToDomains(db);
    db.exec("COMMIT");
    assert.equal(schemaOf(db), before, "a second run changes nothing");
    assert.equal(m.domainsFolder(jarvis), join(jarvis, "domains"));
    closeDb();

    // ---- an older build ran after: its empty jarvis_tasks is left alone ----
    {
        const both = new DatabaseSync(join(root, "both.db"));
        both.exec("CREATE TABLE jarvis_domains (id TEXT PRIMARY KEY, title TEXT); CREATE TABLE jarvis_tasks (id TEXT PRIMARY KEY, title TEXT);");
        both.exec("INSERT INTO jarvis_domains VALUES ('a', 'kept')");
        both.exec("BEGIN");
        m.migrateTasksToDomains(both);
        both.exec("COMMIT");
        assert.deepEqual(names(both), ["jarvis_domains", "jarvis_tasks"]);
        assert.equal(both.prepare("SELECT title FROM jarvis_domains").get().title, "kept");
        both.close();
    }

    // ---- a folder that can't move yet keeps its old place ----
    {
        const other = join(root, "other");
        mkdirSync(join(other, "tasks"), { recursive: true });
        writeFileSync(join(other, "domains"), "a file in the way");
        assert.equal(m.domainsFolder(other), join(other, "domains"), "a domains entry already there wins");
        const fresh = join(root, "fresh");
        assert.equal(m.domainsFolder(fresh), join(fresh, "domains"), "with neither, the new folder");
        assert.equal(existsSync(join(fresh, "tasks")), false);
    }

    console.log("domain-migration harness: ok");
} finally {
    try {
        (await import("../store.mjs")).closeDb();
    } catch {
        /* already closed */
    }
    rmSync(root, { recursive: true, force: true });
}
