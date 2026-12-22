// node tools/continue-threshold-test.mjs: a title that isn't in Continue Watching yet is only told to
// Stremio once it has played for two minutes (dxbi-tv.js: Android phones and TVs, iPhone)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "tv/app/src/main/assets/dxbi-tv.js"), "utf8").replace(/\r\n/g, "\n");
const cut = (from, to) => {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  assert.ok(start > 0 && end > start, `code found: ${from}`);
  return source.slice(start, end);
};
const code = [
  cut("  const TRIAL_MS = ", "  // The title's own colour for the player's seek bar"),
  cut("  async function closeHandoff(", "  // The native player closed: the app keeps how"),
].join("\n");
assert.match(source, /if \(!\(lib && lib\.timeOffset > 0\)\) handoff\.trial = new Trial\(resumeMs\);/, "only titles without a place are held back");

// A player on a title; `listed`: it's in Continue Watching already
function player({ listed = false, startMs = 0, phone = false } = {}) {
  const clock = { now: 1_000_000 };
  const sent = [];
  const ctx = {
    tv: {}, location: { hash: "#/player/x" }, history: { back() {} }, console, Math, Promise, Object,
    Date: { now: () => clock.now }, window: phone ? { __dxbiEngine: {} } : {}, setTimeout() {},
    silenceWebPlayer() {}, note() {}, toast() {}, dispatch: (a) => sent.push(a.args), markFinished: async () => sent.push({ action: "finished" }),
    playerState: async () => null, nextLinkFor: async () => null,
  };
  vm.runInNewContext(`let handoff = null;\n${code}\nthis.open = (listed, startMs) => { handoff = { hash: location.hash, videoId: "tt1", started: Date.now(), creditsAt: 0 }; if (!listed) handoff.trial = new Trial(startMs); };\nthis.close = closeHandoff;`, ctx);
  ctx.open(listed, startMs);
  let at = startMs;
  const FILM = 5_400_000;
  return {
    times: () => sent.filter((a) => a.action === "TimeChanged").map((a) => a.args.time),
    sent,
    // `seconds` of reports, one every 5
    run(seconds, paused = false) {
      for (let i = 0; i < seconds; i += 5) {
        clock.now += 5000;
        if (!paused) at += 5000;
        ctx.tv.onProgress(at, FILM, paused);
      }
    },
    seek(ms) { at = ms; },
    silence(seconds) { clock.now += seconds * 1000; },
    close: (ms = at, { ended = false, duration = FILM } = {}) => ctx.close(ms, duration, ended, "", false),
  };
}

let p = player();
p.run(10);
await p.close();
assert.deepEqual(p.sent, [], "ten seconds: Stremio hears nothing");
console.log("PASS a quick try stays out of Continue Watching");

p = player();
p.run(110);
assert.equal(p.times().length, 0);
p.run(30);
assert.equal(p.times()[0], 5000, "Stremio starts counting from where it began");
assert.ok(p.times()[1] >= 120000 && p.times()[1] <= 130000);
await p.close();
assert.equal(p.times().at(-1), 140000, "the place it closed on is kept");
console.log("PASS two minutes in, its place is kept");

p = player();
p.run(10);
p.seek(3_600_000);
p.run(10);
p.run(600, true);
await p.close();
assert.equal(p.times().length, 0, "an hour in, but watched for 20 s");
console.log("PASS skipping ahead and pausing don't count");

p = player({ listed: true, startMs: 900_000 });
p.run(5);
assert.deepEqual(p.times(), [905_000]);
console.log("PASS a title already on the list keeps its place at once");

// Another app plays it: one report, when it closes
p = player();
p.silence(600);
await p.close(590_000);
assert.equal(p.times().at(-1), 590_000, "ten minutes in VLC");
p = player();
p.silence(30);
await p.close(3_600_000);
assert.equal(p.times().length, 0, "half a minute in VLC, skipped to an hour in");
console.log("PASS other players count by the time that went by");

p = player({ phone: true });
p.run(60);
await p.close(60_000, { ended: true, duration: 60_000 });
assert.equal(p.times().at(-1), 60_000);
assert.ok(p.sent.some((a) => a.action === "Ended") && p.sent.some((a) => a.action === "finished"), "marked watched");
console.log("PASS a short video watched to its end still counts");
