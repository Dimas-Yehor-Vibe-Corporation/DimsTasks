const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "src", "js", "model.js"), "utf8");
const context = vm.createContext({ crypto: { randomUUID: () => "generated" }, INBOX_LIST_ID: "inbox" });
vm.runInContext(`${source}\nthis.model = { earliestGroupTime, resolveAccentColorId, isValidTodayLayoutShape, normalizeTodayGroups, createTodayGroup, assignTodayGroupTasks, removeTodayGroupTasks, ungroupTodayGroup, setTodayGroupCollapsed, setTodayGroupTitle, recolorTodayGroup, moveTodayOuterItem, reorderTodayOuterTaskBlock, shiftTodayGroupTask, reorderTodayGroupTaskBlock, moveDayPlanTaskBlock, carryTodayProjectGroup };`, context);
const m = context.model;
const date = "2026-10-23";
const tasks = ["a", "b", "c", "d", "e"].map((id, i) => ({ id, todayPosition: i, createdAt: `2026-10-23T0${i}:00:00Z` }));
const plain = value => JSON.parse(JSON.stringify(value));
const ids = layout => Array.from(layout.items, item => `${item.type}:${item.id}`);

test("earliest group time uses only unfinished timed members and preserves manual order", () => {
  const members = ["late", "untimed", "completed", "legacy-done", "early", "missing"];
  const tasksById = new Map([
    ["late", { dueTime: "16:00" }],
    ["untimed", {}],
    ["completed", { dueTime: "00:00", status: "completed" }],
    ["legacy-done", { dueTime: "01:00", done: true }],
    ["early", { dueTime: "08:30" }],
    ["outside", { dueTime: "05:00" }]
  ]);
  assert.equal(m.earliestGroupTime(members, tasksById), "08:30");
  assert.equal(m.earliestGroupTime(["untimed", "completed", "legacy-done", "missing"], tasksById), null);
  assert.equal(m.earliestGroupTime(["midnight"], new Map([["midnight", { dueTime: "00:00" }]])), "00:00");
  assert.deepEqual(members, ["late", "untimed", "completed", "legacy-done", "early", "missing"]);
});

test("additional project steps do not pass groups forward and retain their own placement", () => {
  const first = { id: "first", projectId: "project", projectPosition: 0, status: "active", dueDate: date };
  const next = { ...first, id: "next", projectPosition: 1, showOutsideProject: true };
  const steps = [first, next];
  const nextDone = { ...next, status: "completed" };
  const firstDone = { ...first, status: "completed" };
  const nextGroup = m.createTodayGroup(null, steps, date, "#2D9E6B", ["next"], "green");
  assert.equal(m.carryTodayProjectGroup(nextGroup, steps, nextDone, date), null);
  const firstGroup = m.createTodayGroup(null, steps, date, "#2D9E6B", ["first"], "green");
  assert.equal(m.carryTodayProjectGroup(firstGroup, steps, firstDone, date), null);
  const separateGroups = m.createTodayGroup(firstGroup, steps, date, "#3A7BD5", ["next"], "blue");
  assert.equal(m.carryTodayProjectGroup(separateGroups, steps, firstDone, date), null);
  const undatedNext = { ...next, dueDate: null };
  assert.equal(m.carryTodayProjectGroup(firstGroup, [first, undatedNext], firstDone, date), null);
});

test("drag moves a mixed selection in screen order and keeps the target collapsed", () => {
  const plan = { date, groups: [
    { id: "blue", color: "#3A7BD5", title: null, collapsed: false, taskIds: ["b", "c"] },
    { id: "orange", color: "#E05A3A", title: null, collapsed: true, taskIds: ["d", "e"] }
  ], items: [{ type: "task", id: "a" }, { type: "group", id: "blue" }, { type: "group", id: "orange" }] };
  const moved = m.moveDayPlanTaskBlock(plan, tasks, date, ["c", "a", "b"], "orange", "task", "e");
  assert.deepEqual(ids(moved), ["group:orange"]);
  assert.deepEqual(plain(moved.groups[0].taskIds), ["d", "a", "b", "c", "e"]);
  assert.equal(moved.groups[0].collapsed, true);
  const outside = m.moveDayPlanTaskBlock(moved, tasks, date, ["b", "d"], null, "group", "orange");
  assert.deepEqual(ids(outside), ["task:d", "task:b", "group:orange"]);
  assert.deepEqual(plain(outside.groups[0].taskIds), ["a", "c", "e"]);
  const flat = m.moveDayPlanTaskBlock(outside, tasks, date, ["a", "c", "e"], null, "task", null);
  assert.deepEqual(ids(flat), ["task:d", "task:b", "task:a", "task:c", "task:e"]);
  assert.equal(flat.groups.length, 0);
});

test("the next project step inherits its predecessor's Today group only when visible today", () => {
  const steps = ["first", "second", "third"].map((id, projectPosition) => ({
    id, projectId: "project", projectPosition, status: "active", dueDate: date, createdAt: `2026-10-23T0${projectPosition}:00:00Z`
  }));
  const plan = m.createTodayGroup(null, [steps[0]], date, "#2D9E6B", ["first"], "green");
  const firstDone = { ...steps[0], status: "completed" };
  const inherited = m.carryTodayProjectGroup(plan, steps, firstDone, date);
  assert.deepEqual(plain(inherited.groups[0].taskIds), ["second"]);
  assert.deepEqual(ids(inherited), ["group:green"]);
  const secondDone = { ...steps[1], status: "completed" };
  assert.deepEqual(plain(m.carryTodayProjectGroup(inherited, [firstDone, ...steps.slice(1)], secondDone, date).groups[0].taskIds), ["third"]);
  assert.equal(m.carryTodayProjectGroup(plan, [steps[0], { ...steps[1], dueDate: "2026-10-24" }, steps[2]], firstDone, date), null);
});

test("creation takes the first selected slot and preserves visible member order without touching tasks", () => {
  const before = plain(tasks);
  const group = m.createTodayGroup(null, tasks, date, "#2D9E6B", ["d", "b"], "green");
  assert.deepEqual(ids(group), ["task:a", "group:green", "task:c", "task:e"]);
  assert.deepEqual(plain(group.groups[0]), { id: "green", color: "#2D9E6B", title: null, collapsed: false, taskIds: ["b", "d"] });
  assert.deepEqual(tasks, before);
  assert.equal(m.normalizeTodayGroups(group, tasks, "2026-10-24"), null);
  assert.throws(() => m.createTodayGroup(group, tasks, date, "#2D9E6B", ["a"], "another"));
});

test("palette aliases resolve without changing stored group colors", () => {
  for (const palette of ["classic", "open-color", "tailwind"]) {
    const green = palette === "tailwind" ? "green-tw" : "#2D9E6B";
    for (const [id, expected] of Object.entries({
      green: "#2D9E6B", emerald: "#2D9E6B", "green-tw": green,
      purple: "#9B59B6", violet: "#9B59B6", "purple-tw": "purple-tw"
    })) {
      assert.equal(m.resolveAccentColorId(id, palette), expected);
      const original = m.createTodayGroup(null, tasks, date, id, ["b"], "group");
      assert.equal(m.normalizeTodayGroups(original, tasks, date).groups[0].color, id);
    }
  }
});

test("all extra Tailwind colors survive group creation, recoloring and normalization", () => {
  const initial = m.createTodayGroup(null, tasks, date, "#2D9E6B", ["b"], "group");
  for (const color of ["amber", "green-tw", "teal", "cyan", "sky", "indigo", "purple-tw", "fuchsia", "rose", "stone", "taupe"]) {
    const created = m.createTodayGroup(initial, tasks, date, color, ["c"], "extra");
    assert.equal(m.isValidTodayLayoutShape(created), true);
    assert.deepEqual(Array.from(m.normalizeTodayGroups(created, tasks, date).groups, group => group.color), ["#2D9E6B", color]);
    const recolored = m.recolorTodayGroup(initial, tasks, date, "group", color);
    assert.equal(recolored.groups[0].color, color);
  }
});

test("assignment, removal, and ungrouping preserve positions and return baseline after last group", () => {
  const first = m.createTodayGroup(null, tasks, date, "#2D9E6B", ["b", "d"], "green");
  const second = m.createTodayGroup(first, tasks, date, "#3A7BD5", ["e"], "blue");
  const assigned = m.assignTodayGroupTasks(second, tasks, date, "green", ["c", "e"]);
  assert.deepEqual(plain(assigned.groups[0].taskIds), ["b", "d", "c", "e"]);
  assert.equal(assigned.groups.length, 1);
  assert.deepEqual(ids(assigned), ["task:a", "group:green"]);
  const removed = m.removeTodayGroupTasks(assigned, tasks, date, "green", ["d", "e"]);
  assert.deepEqual(ids(removed), ["task:a", "group:green", "task:d", "task:e"]);
  assert.equal(m.ungroupTodayGroup(removed, tasks, date, "green"), null);
  assert.deepEqual(plain(second.groups[0].taskIds), ["b", "d"]);
});

test("quick additions prepend to an existing group on both day plans", () => {
  for (const day of [date, "2026-10-24"]) {
    const group = m.createTodayGroup(null, tasks, day, "#2D9E6B", ["b", "d"], "green");
    const added = { id: "new", todayPosition: 0, createdAt: `${day}T10:00:00Z` };
    const updated = m.assignTodayGroupTasks(group, [...tasks, added], day, "green", ["new"], true);
    assert.deepEqual(plain(updated.groups[0].taskIds), ["new", "b", "d"]);
    assert.deepEqual(plain(m.normalizeTodayGroups(updated, [...tasks, added], day).groups[0].taskIds), ["new", "b", "d"]);
  }
});

test("removing the final member removes its group and the final group restores baseline", () => {
  const first = m.createTodayGroup(null, tasks, date, "#3A7BD5", ["b"], "blue");
  const second = m.createTodayGroup(first, tasks, date, "#E05A3A", ["d"], "orange");
  const withoutBlue = m.removeTodayGroupTasks(second, tasks, date, "blue", ["b"]);
  assert.deepEqual(plain(withoutBlue.groups.map(group => group.id)), ["orange"]);
  assert.deepEqual(ids(withoutBlue), ["task:a", "task:b", "task:c", "group:orange", "task:e"]);
  assert.equal(m.removeTodayGroupTasks(withoutBlue, tasks, date, "orange", ["d"]), null);
  assert.equal(m.normalizeTodayGroups(first, tasks.filter(task => task.id !== "b"), date), null);
});

test("group drag reorders only members of that group; removed tasks return to base order", () => {
  const first = m.createTodayGroup(null, tasks, date, "#3A7BD5", ["b", "c", "d"], "blue");
  const second = m.createTodayGroup(first, tasks, date, "#E05A3A", ["e"], "orange");
  const reordered = m.reorderTodayGroupTaskBlock(second, tasks, date, "blue", new Set(["c", "d", "e"]), "b");
  assert.deepEqual(plain(reordered.groups.map(group => group.taskIds)), [["c", "d", "b"], ["e"]]);
  const removed = m.removeTodayGroupTasks(reordered, tasks, date, "blue", ["d"]);
  assert.deepEqual(ids(removed), ["task:a", "group:blue", "task:d", "group:orange"]);
  assert.deepEqual(plain(removed.groups[0].taskIds), ["c", "b"]);
  assert.deepEqual(plain(second.groups[0].taskIds), ["b", "c", "d"]);
});

test("outer movement, collapse, and one-step member shift stay in the daily layout", () => {
  const group = m.createTodayGroup(null, tasks, date, "#2D9E6B", ["b", "c"], "green");
  const moved = m.moveTodayOuterItem(group, tasks, date, "group", "green", "task", "e");
  assert.deepEqual(ids(moved), ["task:a", "task:d", "group:green", "task:e"]);
  const collapsed = m.setTodayGroupCollapsed(moved, tasks, date, "green", true);
  assert.equal(collapsed.groups[0].collapsed, true);
  assert.deepEqual(plain(m.shiftTodayGroupTask(collapsed, tasks, date, "green", "c", -1).groups[0].taskIds), ["c", "b"]);
  assert.deepEqual(plain(m.shiftTodayGroupTask(collapsed, tasks, date, "green", "b", -1).groups[0].taskIds), ["b", "c"]);
});

test("renaming a group persists its title while keeping its color and member order", () => {
  const group = m.createTodayGroup(null, tasks, date, "#3A7BD5", ["b", "c"], "blue");
  const renamed = m.setTodayGroupTitle(group, tasks, date, "blue", "  Мої справи  ");
  assert.equal(renamed.groups[0].title, "Мої справи");
  assert.equal(renamed.groups[0].color, "#3A7BD5");
  assert.deepEqual(plain(renamed.groups[0].taskIds), ["b", "c"]);
  assert.equal(m.normalizeTodayGroups(renamed, tasks, date).groups[0].title, "Мої справи");
  assert.throws(() => m.setTodayGroupTitle(group, tasks, date, "blue", "   "));
  assert.equal(m.isValidTodayLayoutShape({ ...group, groups: [{ ...group.groups[0], title: " " }] }), false);
});

test("recoloring to an unused color keeps the group and its tasks", () => {
  const green = m.createTodayGroup(null, tasks, date, "#2D9E6B", ["b"], "green");
  const recolored = m.recolorTodayGroup(green, tasks, date, "green", "#D4A017");
  assert.deepEqual(plain(recolored.groups[0]), { id: "green", color: "#D4A017", title: null, collapsed: false, taskIds: ["b"] });
  assert.deepEqual(ids(recolored), ids(green));
  assert.deepEqual(plain(green.groups[0].taskIds), ["b"]);
});

test("merging into an occupied color keeps the chosen group's name and position", () => {
  const green = m.setTodayGroupTitle(m.createTodayGroup(null, tasks, date, "#2D9E6B", ["b", "c"], "green"), tasks, date, "green", "Робота");
  const both = m.createTodayGroup(green, tasks, date, "#D4A017", ["e"], "yellow");
  const keepGreen = m.recolorTodayGroup(both, tasks, date, "green", "#D4A017", "green");
  assert.deepEqual(plain(keepGreen.groups.map(group => ({ id: group.id, color: group.color, title: group.title, taskIds: group.taskIds }))),
    [{ id: "green", color: "#D4A017", title: "Робота", taskIds: ["b", "c", "e"] }]);
  assert.deepEqual(ids(keepGreen), ["task:a", "group:green", "task:d"]);
  const keepYellow = m.recolorTodayGroup(both, tasks, date, "green", "#D4A017", "yellow");
  assert.deepEqual(plain(keepYellow.groups.map(group => ({ id: group.id, title: group.title, taskIds: group.taskIds }))),
    [{ id: "yellow", title: "Жовта", taskIds: ["e", "b", "c"] }]);
  assert.deepEqual(ids(keepYellow), ["task:a", "task:d", "group:yellow"]);
  assert.deepEqual(plain(both.groups.map(group => group.taskIds)), [["b", "c"], ["e"]]);
  assert.throws(() => m.recolorTodayGroup(both, tasks, date, "green", "#D4A017", "missing"));
});

test("ungrouped tasks move across groups as a block without changing group members", () => {
  const blue = m.createTodayGroup(null, tasks, date, "#3A7BD5", ["b"], "blue");
  const orange = m.createTodayGroup(blue, tasks, date, "#E05A3A", ["d"], "orange");
  const moved = m.reorderTodayOuterTaskBlock(orange, tasks, date, new Set(["a", "e"]), "group", "orange");
  assert.deepEqual(ids(moved), ["group:blue", "task:c", "task:a", "task:e", "group:orange"]);
  assert.deepEqual(plain(moved.groups.map(group => group.taskIds)), [["b"], ["d"]]);
  assert.deepEqual(ids(orange), ["task:a", "group:blue", "task:c", "group:orange", "task:e"]);
});

test("normalization removes stale and duplicate references and prepends newly visible tasks", () => {
  const group = m.createTodayGroup(null, tasks, date, "#2D9E6B", ["b"], "green");
  const bad = { ...group, groups: [
    { ...group.groups[0], taskIds: ["b", "b", "gone", "c"] },
    { id: "duplicate-color", color: "#2D9E6B", collapsed: false, taskIds: ["d"] }
  ], items: [{ type: "group", id: "green" }, { type: "group", id: "green" },
    { type: "task", id: "c" }, { type: "task", id: "a" }, { type: "task", id: "a" },
    { type: "task", id: "gone" }, { type: "group", id: "missing" }] };
  const fresh = { id: "fresh", todayPosition: null, createdAt: "2026-10-23T10:00:00Z" };
  const normalized = m.normalizeTodayGroups(bad, [...tasks, fresh], date);
  assert.deepEqual(plain(normalized.groups.map(item => item.id)), ["green"]);
  assert.deepEqual(plain(normalized.groups[0].taskIds), ["b", "c"]);
  assert.deepEqual(ids(normalized), ["task:fresh", "task:d", "task:e", "group:green", "task:a"]);
  const hidden = m.normalizeTodayGroups(group, tasks.filter(task => task.id !== "b"), date);
  assert.equal(hidden, null);
  assert.throws(() => m.assignTodayGroupTasks(group, tasks, date, "green", ["gone"]));
});

test("stored shape rejects duplicate colors, members, outer references, and malformed groups", () => {
  const good = m.createTodayGroup(null, tasks, date, "#2D9E6B", ["b"], "green");
  assert.equal(m.isValidTodayLayoutShape(good), true);
  assert.equal(m.isValidTodayLayoutShape({ ...good, groups: [...good.groups, { ...good.groups[0], id: "other" }] }), false);
  assert.equal(m.isValidTodayLayoutShape({ ...good, items: [...good.items, good.items[0]] }), false);
  assert.equal(m.isValidTodayLayoutShape({ ...good, groups: [{ ...good.groups[0], taskIds: ["b", "b"] }] }), false);
  assert.equal(m.isValidTodayLayoutShape({ ...good, groups: [{ ...good.groups[0], collapsed: "yes" }] }), false);
});

test("Tailwind-only colors survive day-plan validation and normalization alongside legacy ids", () => {
  const tasks = [{ id: "red-task" }, { id: "lime-task" }, { id: "green-task" }];
  const date = "2026-12-12";
  let layout = null;
  for (const [index, color] of ["red", "lime", "#2D9E6B"].entries()) {
    layout = m.createTodayGroup(layout, tasks, date, color, [tasks[index].id], color);
  }
  assert.equal(m.isValidTodayLayoutShape(layout), true);
  assert.deepEqual(plain(m.normalizeTodayGroups(layout, tasks, date).groups.map(group => group.color)),
    ["red", "lime", "#2D9E6B"]);
});

test("sand can be assigned and recolored independently of existing gray in both day plans", () => {
  for (const date of ["2026-12-12", "2026-12-13"]) {
    const gray = m.createTodayGroup(null, tasks, date, "#607D8B", ["a"], "gray");
    const assigned = m.createTodayGroup(gray, tasks, date, "sand", ["b"], "new");
    const blue = m.createTodayGroup(gray, tasks, date, "#3A7BD5", ["b"], "new");
    const recolored = m.recolorTodayGroup(blue, tasks, date, "new", "sand");
    for (const plan of [assigned, recolored]) {
      assert.equal(m.isValidTodayLayoutShape(plan), true);
      const groups = m.normalizeTodayGroups(plan, tasks, date).groups;
      assert.deepEqual(plain(groups.map(group => [group.id, group.color])),
        [["gray", "#607D8B"], ["new", "sand"]]);
    }
  }
});
