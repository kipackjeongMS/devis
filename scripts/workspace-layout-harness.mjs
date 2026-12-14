import assert from "node:assert/strict";

// The Workspace's layout (web/src/workspaceLayout.ts) in both places what needs you can show:
// its own Needs you panel (the default) or Devis's chat (Settings > Workspace).
const L = await import("../web/workspaceLayout.js");

const ids = (layout) => layout.columns.map((c) => c.panels.map((p) => p.id));

// ---- the panel, the default ----
{
    L.setNeedsPanel(true);
    assert.equal(L.hasNeedsPanel(), true);
    assert.deepEqual([...L.sections()], ["needs", "domains", "prs", "comms", "meetings", "s360", "todos", "note"]);
    assert.equal(L.isSection("needs"), true);
    assert.deepEqual(ids(L.defaultLayout()), [["needs", "todos", "note"], ["devis"], ["domains", "prs", "meetings", "comms", "s360"]]);
    assert.equal(L.isDefault(L.defaultLayout()), true);
    assert.equal(L.PANEL_NAME.needs, "Needs you");
    assert.equal(L.PANEL_NAME.s360, "S360");
}

// ---- Devis's chat ----
{
    L.setNeedsPanel(false);
    assert.equal(L.hasNeedsPanel(), false);
    assert.deepEqual([...L.sections()], ["domains", "prs", "comms", "meetings", "s360", "todos", "note"]);
    assert.equal(L.isSection("needs"), false, "no Needs you panel to place");
    assert.equal(L.isPanelId("needs"), false);
    assert.deepEqual(L.ALL_SECTIONS.includes("needs"), true, "it's still one there can be");
    assert.deepEqual(ids(L.defaultLayout()), [["todos", "note"], ["devis"], ["domains", "prs", "meetings", "comms", "s360"]]);
    assert.equal(L.isDefault(L.defaultLayout()), true);

    // A layout saved with the panel drops it, and its column when that was all it held.
    const withNeeds = {
        columns: [
            { w: 0.2, panels: [{ id: "needs" }] },
            { w: 0.5, panels: [{ id: "devis" }] },
            { w: 0.3, panels: [{ id: "todos" }, { id: "note" }, { id: "domains" }, { id: "prs" }, { id: "meetings" }, { id: "comms" }] },
        ],
        flat: ["needs", "domains", "prs", "comms", "meetings", "todos", "note"],
    };
    const read = L.normalize(withNeeds);
    assert.deepEqual(ids(read), [["devis"], ["todos", "note", "domains", "prs", "meetings", "s360", "comms"]]);
    assert.ok(Math.abs(read.columns[0].w + read.columns[1].w - 1) < 1e-9, "the widths still add up");
    assert.deepEqual(read.flat, ["domains", "prs", "comms", "meetings", "s360", "todos", "note"]);
}

// ---- back to the panel ----
{
    L.setNeedsPanel(true);
    // Saved while in the chat: Needs you goes back over To-dos, wherever To-dos is.
    const saved = {
        columns: [
            { w: 0.6, panels: [{ id: "devis" }] },
            { w: 0.4, panels: [{ id: "domains" }, { id: "todos", g: 2 }, { id: "note" }, { id: "prs" }, { id: "meetings" }, { id: "comms" }] },
        ],
    };
    assert.deepEqual(ids(L.normalize(saved)), [["devis"], ["domains", "needs", "todos", "note", "prs", "meetings", "s360", "comms"]]);
    assert.equal(L.normalize(saved).columns[1].panels.find((p) => p.id === "todos").g, 2, "To-dos keeps its height share");

    // No To-dos placed (an old layout with nothing but Devis): it goes with the rest, in a column of its own.
    const bare = L.normalize({ columns: [{ w: null, panels: [{ id: "devis" }] }] });
    assert.deepEqual(ids(bare), [["devis"], ["needs", "domains", "prs", "comms", "meetings", "s360", "todos", "note"]]);

    // The flat list: Needs you comes back first.
    const flat = L.normalize({ columns: saved.columns, flat: ["todos", "domains", "note", "prs", "comms", "meetings"] });
    assert.deepEqual(flat.flat, ["needs", "todos", "domains", "note", "prs", "comms", "meetings", "s360"]);

    // A layout that has it keeps it where it was.
    const kept = L.normalize({
        columns: [
            { w: 0.5, panels: [{ id: "devis" }, { id: "needs", g: 0.5 }] },
            { w: 0.5, panels: [{ id: "domains" }, { id: "prs" }, { id: "comms" }, { id: "meetings" }, { id: "todos" }, { id: "note" }] },
        ],
    });
    assert.deepEqual(ids(kept), [["devis", "needs"], ["domains", "prs", "comms", "meetings", "s360", "todos", "note"]]);
    assert.equal(kept.columns[0].panels[1].g, 0.5);
}

// ---- S360, new since a layout was saved ----
{
    L.setNeedsPanel(true);
    // It goes in under Meetings, wherever Meetings is, and the rest keep their places and sizes.
    const before = {
        columns: [
            { w: 0.3, panels: [{ id: "needs" }, { id: "meetings", g: 1.5 }, { id: "todos" }, { id: "note" }] },
            { w: 0.4, panels: [{ id: "devis" }] },
            { w: 0.3, panels: [{ id: "domains" }, { id: "prs" }, { id: "comms" }] },
        ],
        flat: ["needs", "domains", "prs", "comms", "meetings", "todos", "note"],
    };
    const read = L.normalize(before);
    assert.deepEqual(ids(read), [["needs", "meetings", "s360", "todos", "note"], ["devis"], ["domains", "prs", "comms"]]);
    assert.equal(read.columns[0].panels[1].g, 1.5, "Meetings keeps its height share");
    assert.equal(read.columns[0].panels[2].g, undefined, "S360 takes the default share");
    assert.deepEqual(read.columns.map((c) => c.w), [0.3, 0.4, 0.3]);
    assert.deepEqual(read.flat, ["needs", "domains", "prs", "comms", "meetings", "s360", "todos", "note"]);
    // The old default (without S360) isn't the default anymore: S360 lands under Meetings there.
    const oldDefault = {
        columns: [
            { w: 0.25, panels: [{ id: "needs", g: 1 }, { id: "todos", g: 1 }, { id: "note", g: 1 }] },
            { w: 0.54, panels: [{ id: "devis" }] },
            { w: 0.21, panels: [{ id: "domains", g: 1.1 }, { id: "prs", g: 0.9 }, { id: "meetings", g: 1 }, { id: "comms", g: 1 }] },
        ],
    };
    assert.deepEqual(ids(L.normalize(oldDefault))[2], ["domains", "prs", "meetings", "s360", "comms"]);
}

// ---- saved before Tasks were renamed Domains ----
{
    L.setNeedsPanel(true);
    const old = {
        columns: [
            { w: 0.3, panels: [{ id: "needs" }, { id: "todos" }, { id: "note" }] },
            { w: 0.4, panels: [{ id: "devis" }] },
            { w: 0.3, panels: [{ id: "comms", g: 1.2, tabs: ["tasks", "comms"] }, { id: "prs" }, { id: "meetings" }, { id: "s360" }] },
        ],
        flat: ["needs", "tasks", "prs", "comms", "meetings", "s360", "todos", "note"],
    };
    const read = L.normalize(old);
    assert.deepEqual(read.columns[2].panels[0], { id: "comms", g: 1.2, tabs: ["domains", "comms"] }, "the Tasks tab is the Domains tab, where it was");
    assert.deepEqual(ids(read)[2], ["comms", "prs", "meetings", "s360"], "and isn't put back a second time");
    assert.deepEqual(read.flat, ["needs", "domains", "prs", "comms", "meetings", "s360", "todos", "note"]);
    assert.equal(L.findPanel(L.normalize({ columns: [{ w: 0.5, panels: [{ id: "devis" }] }, { w: 0.5, panels: [{ id: "tasks", g: 3 }] }] }), "domains").col, 1);
    assert.equal(L.renamedSection("tasks"), "domains");
    assert.equal(L.renamedSection("prs"), "prs");
}

// ---- tabs: sections sharing one place ----
{
    L.setNeedsPanel(true);
    const base = L.defaultLayout();
    // Dropped on another's title, a panel joins it as a tab and shows; its own place goes.
    const t1 = L.tabInto(base, "comms", "domains");
    assert.deepEqual(ids(t1), [["needs", "todos", "note"], ["devis"], ["comms", "prs", "meetings", "s360"]]);
    assert.deepEqual(t1.columns[2].panels[0], { id: "comms", g: 1.1, tabs: ["domains", "comms"] }, "the group keeps the target's height share");
    assert.equal(base.columns[2].panels[0].tabs, undefined, "the layout given is left alone");
    assert.equal(L.isDefault(t1), false);
    // From another column, at a place among the tabs.
    const t2 = L.tabInto(t1, "note", "comms", 1);
    assert.deepEqual(ids(t2)[0], ["needs", "todos"]);
    assert.deepEqual(t2.columns[2].panels[0].tabs, ["domains", "note", "comms"]);
    assert.equal(t2.columns[2].panels[0].id, "note");
    // Along its own tabs it just moves, and shows.
    const t3 = L.tabInto(t2, "domains", "note", 2);
    assert.deepEqual(t3.columns[2].panels[0].tabs, ["note", "comms", "domains"]);
    assert.equal(t3.columns[2].panels[0].id, "domains");
    // Into another group: it leaves its own, and the tab beside it shows there.
    const t4 = L.tabInto(L.tabInto(t2, "prs", "needs"), "note", "needs", 0);
    assert.deepEqual(t4.columns[0].panels[0], { id: "note", g: 1, tabs: ["note", "needs", "prs"] });
    assert.deepEqual(t4.columns[2].panels[0], { id: "comms", g: 1.1, tabs: ["domains", "comms"] });
    // Devis is never a tab, nor takes one.
    assert.deepEqual(L.tabInto(base, "devis", "domains"), base);
    assert.deepEqual(L.tabInto(base, "domains", "devis"), base);

    // A tab is found where its group is.
    assert.deepEqual(L.findPanel(t2, "domains"), { col: 2, row: 0 });
    assert.equal(L.slotOf(t2, "comms"), t2.columns[2].panels[0]);
    assert.deepEqual(L.slotIds(t2.columns[2].panels[0]), ["domains", "note", "comms"]);
    assert.deepEqual(L.slotIds(t2.columns[2].panels[1]), ["prs"]);
    // Showing a tab changes only which one shows.
    const shown = L.showTab(t2, "comms");
    assert.equal(shown.columns[2].panels[0].id, "comms");
    assert.deepEqual(shown.columns[2].panels[0].tabs, ["domains", "note", "comms"]);
    assert.equal(t2.columns[2].panels[0].id, "note");
    // The narrow window's list has every section, tabs in their order.
    assert.deepEqual(L.readingOrder(t2), ["needs", "todos", "domains", "note", "comms", "prs", "meetings", "s360"]);
    assert.deepEqual(L.flatOrder(t2), L.readingOrder(t2));

    // Taken out, a tab lands by itself; a group of one is no group.
    const out = L.movePanel(t1, "comms", 2, 1, true);
    assert.deepEqual(ids(out)[2], ["domains", "comms", "prs", "meetings", "s360"]);
    assert.deepEqual(out.columns[2].panels[0], { id: "domains", g: 1.1 });
    assert.deepEqual(out.columns[2].panels[1], { id: "comms" });
    // Taking out the tab that shows, the one beside it shows.
    const out2 = L.movePanel(t2, "note", 0, 2, true);
    assert.deepEqual(out2.columns[2].panels[0], { id: "comms", g: 1.1, tabs: ["domains", "comms"] });
    assert.deepEqual(ids(out2)[0], ["needs", "todos", "note"]);
    // Otherwise the group moves as one: in its column with its height share, across without it.
    const down = L.movePanel(t1, "domains", 2, 2);
    assert.deepEqual(ids(down)[2], ["prs", "meetings", "comms", "s360"]);
    assert.deepEqual(down.columns[2].panels[2], { id: "comms", g: 1.1, tabs: ["domains", "comms"] });
    const across = L.movePanel(t1, "domains", 0, 3);
    assert.deepEqual(ids(across), [["needs", "todos", "note", "comms"], ["devis"], ["prs", "meetings", "s360"]]);
    assert.deepEqual(across.columns[0].panels[3], { id: "comms", tabs: ["domains", "comms"] });
    // A tab to a new column goes alone when asked to.
    const fresh = L.movePanelToNewColumn(t1, "domains", 0, true);
    assert.deepEqual(ids(fresh), [["domains"], ["needs", "todos", "note"], ["devis"], ["comms", "prs", "meetings", "s360"]]);
    assert.equal(fresh.columns[3].panels[0].tabs, undefined);

    // Read back, a group keeps its tabs and the one that shows.
    const back = L.normalize(JSON.parse(JSON.stringify(t2)));
    assert.deepEqual(ids(back), ids(t2));
    assert.deepEqual(back.columns[2].panels[0], { id: "note", g: 1.1, tabs: ["domains", "note", "comms"] });
    // Made whole: each section once, no Devis or unknowns among tabs, groups of one undone,
    // the first tab showing when the one named isn't there, Devis never a group.
    const raw = {
        columns: [
            {
                w: 0.3,
                panels: [
                    { id: "domains", tabs: ["domains", "prs", "devis", "bogus", "prs"], g: 2 },
                    { id: "prs" },
                    { id: "comms", tabs: ["comms"] },
                    { id: "gone", tabs: ["todos", "note"] },
                ],
            },
            { w: 0.7, panels: [{ id: "devis", tabs: ["meetings", "s360"] }, { id: "meetings", tabs: ["meetings", "domains"] }] },
        ],
    };
    const fixed = L.normalize(raw);
    assert.deepEqual(ids(fixed), [["domains", "comms", "needs", "todos"], ["devis", "meetings", "s360"]]);
    assert.deepEqual(fixed.columns[0].panels[0], { id: "domains", tabs: ["domains", "prs"], g: 2 });
    assert.deepEqual(fixed.columns[0].panels[1], { id: "comms" });
    assert.deepEqual(fixed.columns[0].panels[3], { id: "todos", tabs: ["todos", "note"] });
    assert.deepEqual(fixed.columns[1].panels[0], { id: "devis" });
    assert.deepEqual(fixed.columns[1].panels[1], { id: "meetings" });

    // Without the Needs you panel, it leaves its group too.
    L.setNeedsPanel(false);
    const noNeeds = L.normalize({ columns: [{ w: 0.5, panels: [{ id: "needs", tabs: ["needs", "domains"] }] }, { w: 0.5, panels: [{ id: "devis" }] }] });
    assert.deepEqual(noNeeds.columns[0].panels[0], { id: "domains" });
    assert.equal(L.readingOrder(noNeeds).includes("needs"), false);
    L.setNeedsPanel(true);
}

// ---- settings this browser saved under a Tasks key ----
{
    const items = new Map([
        ["adoPrOps.split.task", "0.4"],
        ["adoPrOps.taskLeftFolded", "1"],
    ]);
    globalThis.localStorage = {
        getItem: (k) => (items.has(k) ? items.get(k) : null),
        setItem: (k, v) => void items.set(k, String(v)),
        removeItem: (k) => void items.delete(k),
    };
    const { storedItem } = await import("../web/renamedStorage.js");
    const { savedShare } = await import("../web/splitter.js");
    assert.equal(savedShare("domain"), 0.4, "the domain sheet's split is the task sheet's");
    assert.equal(items.get("adoPrOps.split.domain"), "0.4");
    assert.equal(items.has("adoPrOps.split.task"), false, "the old key goes");
    assert.equal(storedItem("adoPrOps.domainLeftFolded"), "1");
    items.set("adoPrOps.domainPrFolds", "{}");
    items.set("adoPrOps.taskPrFolds", '{"old":true}');
    assert.equal(storedItem("adoPrOps.domainPrFolds"), "{}", "a key saved under its new name wins");
    assert.equal(storedItem("adoPrOps.workspace.layout"), null);
    delete globalThis.localStorage;
}

console.log("workspace-layout harness: ok");
