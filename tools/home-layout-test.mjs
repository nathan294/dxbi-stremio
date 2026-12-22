// node tools/home-layout-test.mjs: Customise Home and Stremio's own order (Settings → Content → Organize
// content) are one for the account's own viewer: changed here, changed there. Other viewers start from it,
// keep only what they changed, can import it again, and never write to Stremio's settings
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "dxbi.plugin.js"), "utf8");
const from = source.indexOf("  const homeLayout = {");
const to = source.indexOf("\n  };\n", from);
assert.ok(from > 0 && to > from, "found homeLayout");

const addon = { transportUrl: "https://a.test/manifest.json", manifest: { id: "a", name: "A" } };
const setting = (id, position, hidden = false, title = null, group = "Board") => ({ group, key: id, position, hidden, title, addon, catalog: { id, type: "movie", name: id } });
const k = (id) => `a/movie/${id}`;
let ctx = { profile: { features: { catalogWeights: true } }, contentSettings: [setting("two", 1), setting("one", 0, false, "Mine"), setting("three", 2, true), setting("one", 5, true, null, "Search")] };
let pulled = null;
let viewer = "kid";
// Stremio's side of it
const act = ({ action, args }) => {
  if (action === "PullUserFromAPI") { if (pulled) ctx = pulled; return; }
  if (action === "PushContentSettingsToAPI") return;
  const list = ctx.contentSettings.filter((x) => x.group === "Board").sort((a, b) => a.position - b.position).map((x) => ({ ...x }));
  const at = list.findIndex((x) => x.key === args.key);
  assert.ok(at >= 0, `${action} on a row Stremio has`);
  if (action === "UpdateContentPosition") list.splice(args.position, 0, ...list.splice(at, 1));
  else if (action === "UpdateContentVisibility") list[at].hidden = !args.state;
  else if (action === "UpdateContentTitle") { assert.notEqual(args.title, ""); list[at].title = args.title; }
  else assert.fail(action);
  ctx = { ...ctx, contentSettings: [...list.map((x, position) => ({ ...x, position })), ...ctx.contentSettings.filter((x) => x.group !== "Board")] };
};
const saved = new Map();
const sent = [];
const plain = (v) => JSON.parse(JSON.stringify(v));
const homeLayout = vm.runInNewContext(`${source.slice(from, to)}\n  };\nhomeLayout`, {
  URL, AbortSignal, Promise, JSON, Set, Map, Date, Object, encodeURIComponent, document: { querySelector: () => null },
  setTimeout: (f, ms) => setTimeout(f, ms >= 2000 ? 30 : 0), clearTimeout, log: (...a) => { throw new Error(a.join(" ")); },
  viewers: { current: () => ({ id: viewer }), list: () => ({ list: [{ id: "main" }, { id: "kid" }] }) },
  store: { get: (key, d) => saved.get(key) ?? d, set: (key, v) => saved.set(key, v === null ? null : plain(v)) },
  core: () => ({ getState: async () => ctx, dispatch: async (m) => { sent.push(m.args.action); act(m.args); } }),
  metadataSource: { url: (a, r, t, id) => `https://a.test/${r}/${t}/${id}.json` },
  fetch: async () => ({ ok: true, json: async () => ({ metas: [{ id: "tt1", type: "movie", name: "Film", imdbRating: "7.1", genres: ["Drama"] }] }) }),
  filterRows: () => {}, scheduleSync: () => {},
});
const stored = () => saved.get(`homeLayout:${viewer}`) ?? null;

// A new install: nothing saved, and Home is Stremio's
await homeLayout.readStremio();
assert.deepEqual(plain(homeLayout.data()), { order: [k("one"), k("two"), k("three")], hidden: [k("three")], names: { [k("one")]: "Mine" } });
assert.equal(homeLayout.active(), false);
let rows = await homeLayout.hiddenRows();
assert.deepEqual(plain(rows.rows.map((r) => [r.id, r.content.type])), [["three", "Err"]], "hidden: listed, not shown");
console.log("PASS a new install follows Stremio's order, hidden rows and names");

// Only what differs is kept, so the rest still follows Stremio
let d = homeLayout.data();
homeLayout.save({ ...d, hidden: [...d.hidden, k("two")] });
assert.deepEqual(stored(), { order: [], hidden: [k("two")], names: {} });
ctx = { ...ctx, contentSettings: [setting("two", 0), setting("one", 1), setting("three", 2, true)] };
await homeLayout.readStremio();
assert.deepEqual(plain(homeLayout.data().order), [k("two"), k("one"), k("three")]);
d = homeLayout.data();
homeLayout.save({ ...d, hidden: [k("three")] });
assert.equal(stored(), null, "back as it was: nothing to keep");
console.log("PASS only the viewer's own changes are kept");

// An arrangement saved by an older dx.bi stays, and what Stremio hides stays hidden
saved.set("homeLayout:kid", { order: [k("one"), k("two")], hidden: [], names: {} });
assert.deepEqual(plain(homeLayout.data()), { order: [k("one"), k("two")], hidden: [k("three")], names: {} });
console.log("PASS an arrangement from before is kept");

// Reset: every row, and Stremio's settings aren't written to
homeLayout.save({ order: [], hidden: [], names: {} });
assert.deepEqual(plain(homeLayout.data().hidden), []);
rows = await homeLayout.hiddenRows();
assert.equal(rows.rows[0].content.type, "Loading");
await rows.pending;
rows = await homeLayout.hiddenRows(false);
assert.equal(rows.rows[0].content.type, "Ready");
assert.deepEqual(plain(rows.rows[0].content.content[0].links), [{ category: "imdb", name: "7.1" }, { category: "Genres", name: "Drama" }]);
assert.deepEqual(sent, []);
console.log("PASS Reset shows every row and leaves Stremio alone");

// Import: read again from the account, then followed
pulled = { ...ctx, contentSettings: [setting("three", 0), setting("two", 1, true), setting("one", 2)] };
assert.equal(await homeLayout.importStremio(), true);
assert.deepEqual(sent, ["PullUserFromAPI"], "reads, never writes");
assert.equal(stored(), null);
assert.deepEqual(plain(homeLayout.data()), { order: [k("three"), k("two"), k("one")], hidden: [k("two")], names: {} });
console.log("PASS Import brings Stremio's latest");

// Without Organize content there's nothing to import, and what's saved stays
pulled = ctx = { profile: { features: { catalogWeights: false } }, contentSettings: ctx.contentSettings };
saved.set("homeLayout:kid", { order: [k("two")], hidden: [], names: {} });
assert.equal(await homeLayout.importStremio(), false);
assert.deepEqual(stored().order, [k("two")]);
console.log("PASS no Stremio order: nothing imported, nothing lost");

// The account's own viewer: Stremio's settings are changed instead, with as few steps as it takes
viewer = "main";
pulled = null;
const board = () => ctx.contentSettings.filter((x) => x.group === "Board").sort((a, b) => a.position - b.position).map((x) => (x.hidden ? "-" : "") + x.key + (x.title ? `=${x.title}` : ""));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fresh = (list) => { ctx = { profile: { features: { catalogWeights: true }, addons: [{ ...addon, manifest: { ...addon.manifest, catalogs: ["a", "b", "c", "d", "e"].map((id) => ({ id, type: "movie" })) } }] }, contentSettings: [...list, setting("a", 0, true, null, "Search")] }; sent.length = 0; };
fresh([setting("a", 0), setting("b", 1, true), setting("c", 2), setting("d", 3), setting("e", 4)]);
await homeLayout.readStremio();
assert.equal(homeLayout.shared(), true);
await homeLayout.save({ order: ["e", "a", "b", "c", "d"].map(k), hidden: [k("d")], names: { [k("c")]: "Mine" } });
assert.deepEqual(board(), ["e", "a", "b", "c=Mine", "-d"]);
assert.deepEqual(sent, ["UpdateContentPosition", "UpdateContentVisibility", "UpdateContentTitle", "UpdateContentVisibility"]);
assert.equal(stored(), null);
assert.deepEqual(plain(homeLayout.data()), { order: ["e", "a", "b", "c", "d"].map(k), hidden: [k("d")], names: { [k("c")]: "Mine" } });
await wait(80);
assert.deepEqual(sent.slice(4), ["PushContentSettingsToAPI"], "sent whole, once, at the end");
await homeLayout.save({ order: ["e", "a", "b", "c", "d"].map(k), hidden: [], names: {} });
assert.deepEqual(board(), ["e", "a", "b", "c", "d"], "a name taken off, nothing hidden");
console.log("PASS changes go to Stremio's settings");

// Every order can be reached
for (let i = 0; i < 200; i++) {
  const order = ["a", "b", "c", "d", "e"].map((id) => [Math.random(), id]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  await homeLayout.save({ ...homeLayout.data(), order: order.map(k) });
  assert.deepEqual(board(), order);
}
// Rows the list leaves out keep their place
await homeLayout.save({ ...homeLayout.data(), order: ["a", "b", "c", "d", "e"].map(k) });
await homeLayout.save({ ...homeLayout.data(), order: ["e", "c", "a"].map(k) });
assert.deepEqual(board(), ["e", "b", "c", "d", "a"]);
console.log("PASS any order, and unlisted rows stay put");

// Several changes at once, and the account's old copy landing on top of them: the last change wins
await wait(80);
pulled = ctx;
const both = [homeLayout.save({ ...homeLayout.data(), hidden: [k("a")] }), homeLayout.save({ ...homeLayout.data(), hidden: [k("a"), k("b")] })];
await Promise.all(both);
ctx = pulled;
assert.deepEqual(plain(homeLayout.data().hidden).sort(), [k("a"), k("b")]);
await homeLayout.readStremio();
assert.deepEqual(plain(homeLayout.data().hidden).sort(), [k("a"), k("b")], "still what was asked for");
await wait(80);
assert.deepEqual(board(), ["e", "-b", "c", "d", "-a"]);
assert.equal(sent.at(-1), "PushContentSettingsToAPI");
pulled = null;
console.log("PASS an older copy from the account doesn't undo a change");

// Changed in Stremio: followed
fresh([setting("c", 0), setting("a", 1, false, "Best"), setting("b", 2, true), setting("d", 3), setting("e", 4)]);
await homeLayout.readStremio();
assert.deepEqual(plain(homeLayout.data()), { order: ["c", "a", "b", "d", "e"].map(k), hidden: [k("b")], names: { [k("a")]: "Best" } });
assert.deepEqual(sent, []);
console.log("PASS changes in Stremio are followed");

// An arrangement from before, with Stremio's untouched: kept, and given to Stremio at the first change only
fresh(["a", "b", "c", "d", "e"].map((id, i) => setting(id, i)));
saved.set("homeLayout:main", { order: [k("d"), k("b")], hidden: [k("c")], names: {} });
await homeLayout.readStremio();
assert.deepEqual(plain(homeLayout.data().hidden), [k("c")]);
assert.deepEqual(sent, []);
await homeLayout.save({ ...homeLayout.data(), hidden: [k("c"), k("e")] });
assert.deepEqual(board(), ["d", "b", "a", "-c", "-e"]);
assert.equal(stored(), null);
// …but not over one made in Stremio
saved.set("homeLayout:main", { order: [k("e")], hidden: [k("a")], names: {} });
assert.deepEqual(plain(homeLayout.data().hidden), [k("c"), k("e")]);
console.log("PASS an arrangement from before never replaces Stremio's");
await wait(80);

// The same addon installed twice: one row here, two there, left alone until that row changes
fresh([setting("a", 0), setting("b", 1), { ...setting("a2", 2, true), catalog: { id: "a", type: "movie", name: "a" } }]);
await homeLayout.readStremio();
await homeLayout.save({ ...homeLayout.data(), hidden: [k("b")] });
assert.deepEqual(board(), ["a", "-b", "-a2"]);
await wait(80);
console.log("PASS an addon installed twice");
