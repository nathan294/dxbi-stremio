// node tools/quick-play-test.mjs: which stream "Just press Play" picks, and that it never starts a debrid download
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "dxbi.plugin.js"), "utf8");
const start = source.indexOf("  const FLAG_LANG = {");
const end = source.indexOf("  const streamTools = {");
assert.ok(start > 0 && end > start, "stream parser found");
const { describeStream, streamChoice, trackChoice, NOT_LISTED } = vm.runInNewContext(`${source.slice(start, end)}
  ({ describeStream, streamChoice, trackChoice, NOT_LISTED })`);

const item = (name, desc, hint = {}, torrent = false) => ({ d: describeStream(name, `${name}\n${desc}`), hint, torrent, label: desc });
const cached4k = item("[RD+] Torrentio\n4k", "Film.2160p.WEB-DL.HDR 👤 40 💾 18 GB ⚙️ RARBG");
const cachedDv = item("[RD+] Torrentio\n4k", "Film.2160p.BluRay.DV 👤 80 💾 30 GB");
const cached1080 = item("[RD+] Torrentio\n1080p", "Film.1080p.WEB-DL 👤 12 💾 4 GB");
const remux = item("[RD+] Torrentio\n4k", "Film.2160p.Remux.HDR 💾 80 GB");
const uncached = item("[RD download] Torrentio\n4k", "Film.2160p.Remux.HDR 👤 900 💾 80 GB");
const cam = item("[RD+] Torrentio\n1080p", "Film.1080p.HDCAM 💾 2 GB");
const torrent = item("Torrentio\n1080p", "Film.1080p.BluRay 👤 300 💾 9 GB", {}, true);
const pick = (items, memory, options) => streamChoice.choose(items, memory, options)?.item.label ?? null;

assert.equal(describeStream("[RD download] Torrentio", "").pending, true);
assert.equal(describeStream("[RD+] Torrentio", "").pending, false);
assert.equal(describeStream("[TB ⚡] Comet", "").instant, true);
assert.equal(describeStream("Torrentio", "").pending, false);
console.log("PASS cached, uncached and plain torrents are told apart");

// Meteor's real description, and a season pack: the file's size, not the pack's
const meteor = describeStream("[P2P] Meteor\n2160p", "📁 Show.S01E01.2160p.mkv\n📺 2160p | remux | hdr10 | h265\n💾 31.07 GiB / 295.96 GiB   👥 30 seeders   ⚙️ FGT");
assert.equal(Math.round(meteor.size / 2 ** 30), 31);
assert.equal(meteor.seeds, 30);
assert.equal(meteor.site, "FGT");
assert.equal(describeStream("Comet", "💾 700 MiB").size, 700 * 2 ** 20);
assert.equal(describeStream("Comet", "💾 1,5 GB").size, 1.5e9);
assert.equal(describeStream("Comet | TB", "Film.1080p.mkv").size, 0);
console.log("PASS sizes in GiB, MiB and GB");

assert.equal(pick([uncached, cam]), null, "nothing safe to start");
assert.equal(pick([uncached, cached1080]), cached1080.label, "never starts a debrid download");
assert.equal(pick([cam, cached1080]), cached1080.label, "never a cinema recording");
console.log("PASS never starts a debrid download or a cinema recording");

assert.equal(pick([cached1080, cached4k]), cached4k.label);
assert.equal(pick([cachedDv, cached4k]), cached4k.label, "HDR before Dolby Vision");
assert.equal(pick([remux, cached4k]), cached4k.label, "an encode before a remux");
assert.equal(pick([torrent, cached1080]), cached1080.label, "ready to play before a torrent");
console.log("PASS ready, then quality, then what keeps playing");

assert.equal(pick([cached4k, cached1080], null, { limit: 1080 }), cached1080.label);
assert.equal(pick([cached4k], null, { limit: 1080 }), cached4k.label, "better too high than nothing");
assert.equal(pick([torrent], null, { torrents: false }), null, "no torrents without a server");
console.log("PASS quality limit and torrents without a server");

const hinted = item("[RD+] Other\n1080p", "Show.S01E02.1080p", { bingeGroup: "group-a" });
assert.equal(streamChoice.choose([cached4k, hinted], { bingeGroup: "group-a" }).how, "same");
assert.equal(pick([cached4k, cached1080], { res: 1080, provider: "Torrentio", langs: [NOT_LISTED] }), cached1080.label, "stays at the chosen quality");
const italian = item("[RD+] Torrentio\n1080p", "Film.1080p.WEB 🇮🇹 💾 4 GB");
assert.equal(pick([cached4k, cached1080, italian], { res: 1080, provider: "Torrentio", langs: ["Italian"] }), italian.label, "stays in the chosen language");
console.log("PASS remembers release, quality and language");

const gone = { res: 720, provider: "Nobody", langs: [] };
assert.equal(pick([cached1080], gone, { fallback: "ask" }), null, "asked to show the list");
assert.equal(pick([cached1080], gone, { fallback: "best" }), cached1080.label);
console.log("PASS missing choice: next best, or the list");

const spareA = item("[RD+] Torrentio\n1080p", "A.1080p.WEB 💾 4 GB", { infoHash: "a" });
const spareB = item("[RD+] Torrentio\n720p", "B.720p.WEB 💾 1 GB", { infoHash: "b" });
const sameRelease = item("[RD+] Other\n4k", "A.2160p.WEB 💾 9 GB", { infoHash: "a" });
const labels = (list) => Array.from(list, (x) => x.label);
assert.deepEqual(labels(streamChoice.spares([spareA, spareB, uncached, cam], spareA)), [spareB.label], "never a download or a cam");
assert.deepEqual(labels(streamChoice.spares([spareA, sameRelease, spareB], spareA)), [spareB.label], "not the same release again");
assert.equal(streamChoice.spares([cached4k, cachedDv, cached1080, remux, spareB], cached4k).length, 2, "two tries at most");
assert.deepEqual(labels(streamChoice.spares([cached4k, cachedDv, cached1080], cached4k)), [cached1080.label, cachedDv.label], "Dolby Vision is the last resort");
assert.deepEqual(labels(streamChoice.spares([cached4k, cachedDv], cached4k)), [cachedDv.label], "but still tried when it's all there is");
console.log("PASS a failed pick moves on to a different safe release");

const upscaled = item("[RD+] Torrentio\n4k", "Breaking Bad. S01. 2008 2160P.Ai Upscaled.BluRay.60FPS.H265");
const real1080 = item("[RD+] Torrentio\n1080p", "Breaking.Bad.S01.1080p.BluRay.x265");
const threeD = item("[RD+] Torrentio\n1080p", "Film.2010.1080p.3D.HSBS.BluRay");
assert.equal(pick([upscaled, real1080]), real1080.label, "real 1080p before fake 4K");
assert.equal(pick([threeD, real1080]), real1080.label, "2D before 3D");
assert.equal(pick([upscaled]), upscaled.label, "still plays if it's all there is");
console.log("PASS upscaled and 3D copies come after real ones");

const details = describeStream("[RD+] Torrentio\n1080p", "[RD+] Torrentio\nFilm.1080p.WEB.x265\n👤 12 💾 4.2 GB ⚙️ RARBG");
assert.equal(details.seeds, 12);
assert.equal(details.site, "RARBG");
assert.equal(details.codec, "HEVC");
assert.equal(details.provider, "Torrentio");
console.log("PASS seeds, provider, site and codec are read");

// ---- Original version with French subtitles (VOSTFR). Titles as Torrentio really writes them
const tio = (quality, title, hint = {}) => item(`Torrentio\n${quality}`, title, hint, true);
const version = (title, original = ["en"]) => streamChoice.fit(tio("", title).d, { original });
assert.equal(version("Oppenheimer.2023.VOSTFR.FANSUB.2160p.10bit.HDR.BluRay.x265-FERVEX\n👤 4 💾 3.82 GB ⚙️ EXT\n🇫🇷"), 3);
assert.equal(version("Oppenheimer.2023.MULTi.VFQ.1080p.BluRay.x264-Slay3R\n👤 30 💾 17.83 GB ⚙️ Torrent9\nMulti Audio / 🇫🇷"), 3);
assert.equal(version("Oppenheimer.2023.Eng.Fre.Ger.Ita.1080p.BluRay.Remux.AVC-SGF\n👤 12 💾 47 GB\n🇬🇧 / 🇮🇹 / 🇫🇷 / 🇩🇪"), 3);
assert.equal(version("Oppenheimer.2023.1080p.BDRip.AV1.Opus.mSubs-HeCviCu\n👤 2 💾 1.5 GB\nMulti Subs"), 2);
assert.equal(version("Oppenheimer.2023.1080p.BluRay.x264-YTS\n👤 900 💾 3 GB"), 1);
assert.equal(version("Oppenheimer.2023.FRENCH.1080p.WEBRip.x264-RZP\n👤 7 💾 3.95 GB\n🇫🇷"), -1, "a French dub");
assert.equal(version("Oppenheimer.2023.1080p.BluRay.x264\n👤 7 💾 3.95 GB\n🇮🇹"), -1, "an Italian dub");
assert.equal(version("The.French.Dispatch.2021.2160p.WEBRip.x265\n👤 33 💾 4.8 GB"), 1, "French in the title isn't a dub");
assert.equal(version("Le Voyage de Chihiro (2001) MULTi-FRENCH/VOSTFR 1080p BluRay x265\n👤 36 💾 4.28 GB", ["ja"]), 3);
assert.equal(version("Amelie.2001.FRENCH.1080p.BluRay\n👤 36 💾 4 GB\n🇫🇷", ["fr"]), 3, "French is the original of a French film");
console.log("PASS tells VOSTFR and MULTi from a dub");

const want = { original: ["en"], audio: "vo", subs: "fr" };
const vf4k = tio("4k", "Film.2023.FRENCH.2160p.BluRay.x265\n👤 400 💾 20 GB\n🇫🇷", { bingeGroup: "torrentio|4k" });
const en4k = tio("4k", "Film.2023.2160p.BluRay.x265\n👤 400 💾 20 GB", { bingeGroup: "torrentio|4k" });
const multi1080 = tio("1080p", "Film.2023.MULTi.VFF.1080p.BluRay.x265\n👤 12 💾 9 GB\nMulti Audio / 🇫🇷");
const multi4k = tio("4k", "Film.2023.MULTi.VFF.2160p.BluRay.x265\n👤 12 💾 20 GB\nMulti Audio / 🇫🇷", { bingeGroup: "torrentio|4k" });
const dead4k = tio("4k", "Film.2023.MULTi.VFF.2160p.Remux\n👤 0 💾 80 GB\nMulti Audio / 🇫🇷");
assert.equal(pick([vf4k, en4k, multi1080], null, { want }), multi1080.label, "French subtitles before 4K");
assert.equal(pick([vf4k, en4k, multi1080, multi4k], null, { want }), multi4k.label, "then the best quality");
assert.equal(pick([multi1080, multi4k], null, { want, limit: 1080 }), multi1080.label, "within the quality limit");
assert.equal(pick([dead4k, multi1080], null, { want }), multi1080.label, "not a torrent nobody shares");
assert.equal(pick([vf4k, en4k], null, { want }), en4k.label, "the original, for an addon's subtitles");
assert.equal(pick([vf4k], null, { want }), null, "shows the list rather than a dub");
assert.equal(pick([vf4k, multi4k], { bingeGroup: "torrentio|4k" }, { want }), multi4k.label, "the next episode doesn't turn into a dub");
assert.equal(pick([vf4k, multi4k], { infoHash: "x" }, { want }), multi4k.label);
assert.deepEqual(labels(streamChoice.spares([vf4k, en4k, multi4k, multi1080], multi4k, { want })), [multi1080.label, en4k.label], "nor does the next try");
console.log("PASS picks the best original version with French subtitles");

const track = (id, lang, label = "", forced = false) => ({ id, lang, label, forced });
assert.equal(trackChoice.audio([track(1, "fre", "VFF"), track(2, "eng", "VO")], "en").id, 2);
assert.equal(trackChoice.audio([track(1, "fre"), track(2, "eng"), track(3, "jpn")], "ja").id, 3);
assert.equal(trackChoice.audio([track(1, "fre"), track(2, "eng", "Director's commentary"), track(3, "eng", "DTS")], "en").id, 3);
assert.equal(trackChoice.audio([track(1, "eng"), track(2, "fre", "VFQ"), track(3, "fre", "VFF")], "fr", false).id, 3);
assert.equal(trackChoice.audio([track(1, "fre"), track(2, "eng")], "vo").id, 2, "original unknown: not the dub");
assert.equal(trackChoice.audio([track(1, "fre"), track(2, "eng")], "es", false), null, "nothing in that language: left alone");
assert.equal(trackChoice.subtitles([track(1, "fre", "FR Forced", true), track(2, "fre", "FR Full"), track(3, "eng")], "fr").id, 2);
assert.equal(trackChoice.subtitles([track(1, "fra", "Forcés"), track(2, "fr-FR", "Français SDH"), track(3, "fra", "Français")], "fr").id, 3);
assert.equal(trackChoice.subtitles([track(1, "fre", "Forced"), track(2, "eng")], "fr"), null, "forced ones never count");
assert.equal(trackChoice.subtitles([track(1, "fre"), track(2, "hrv")], "hr").id, 2, "any language");
assert.equal(trackChoice.subtitles([track(1, "Track 1")], "fr", true).id, 1, "a VOSTFR release's unnamed track");
const closest = trackChoice.sameRelease("Film.2023.1080p.BluRay.x265-QTZ.mkv", "Film.2023.1080p.BluRay.x265-QTZ");
assert.ok(closest > trackChoice.sameRelease("Film.2023.1080p.BluRay.x265-QTZ.mkv", "Film.2023.1080p.WEB-DL.H264-XX"));
console.log("PASS starts the right audio and full subtitles");

// ---- Any voices and subtitles, as the panel asks
const spoken = (title, original = ["en"]) => Object.fromEntries(streamChoice.voices(tio("", title).d, original));
assert.deepEqual(spoken("Film.2023.MULTi.VFF.1080p\nMulti Audio / 🇫🇷"), { fr: true, en: true });
assert.deepEqual(spoken("Film.2023.VOSTFR.1080p\n🇫🇷"), { en: true }, "VOSTFR is subtitles, not voices");
assert.deepEqual(spoken("Film.2023.1080p.BluRay", ["ja"]), { ja: true });
assert.deepEqual(spoken("Film.2023.1080p.BluRay", []), { vo: true }, "original unknown");
assert.equal(spoken("Film (2019) (2160p BluRay)\n🇬🇧 / 🇪🇸 / 🇰🇷 / 🇨🇳 / 🇫🇷", ["ko"]).es, false, "a row of flags may be its subtitles");
assert.deepEqual([...tio("", "Film [2023 BDRip 1080p] 2x Dub + Original (Eng) + Sub (Rus Ukr Eng)").d.subs], ["ru", "uk", "en"]);
assert.deepEqual([...tio("", "Film (2023) 1080p H265 Ita Eng AC3 5.1 Sub Ita Eng - realDMDJ").d.subs], ["it", "en"]);
assert.deepEqual([...tio("", "Film 2023 1080p x265 ESub").d.subs], ["en"]);
assert.equal(pick([vf4k, en4k, multi1080], null, { want: { original: ["en"], audio: "fr", subs: null } }), vf4k.label, "French voices when asked");
assert.equal(pick([vf4k, multi1080], null, { want: { original: ["en"], audio: "fr", subs: "en" } }), multi1080.label, "French voices, English subtitles");
assert.equal(pick([en4k, multi1080], null, { want: { original: ["en"], audio: "vo", subs: null } }), en4k.label, "no subtitles: quality decides");
assert.equal(pick([en4k], null, { want: { original: ["en"], audio: "es", subs: null } }), null);
const quebec4k = tio("4k", "Film.2023.VFQ.2160p.BluRay\n👤 400 💾 20 GB\n🇫🇷");
const france1080 = tio("1080p", "Film.2023.TRUEFRENCH.1080p.BluRay\n👤 40 💾 9 GB\n🇫🇷");
assert.equal(pick([quebec4k, france1080], null, { want: { original: ["en"], audio: "fr", subs: null } }), france1080.label, "VFF before VFQ");
console.log("PASS picks any voices and subtitles");

// ---- A title's streams, kept so opening it again (or starting what was chosen) doesn't search twice
const cut = (from, to) => { const a = source.indexOf(from); const b = source.indexOf(to, a); assert.ok(a > 0 && b > a, from); return source.slice(a, b); };
const world = { now: 0, addons: ["https://a/manifest.json"], fetches: 0, answer: { streams: [{ url: "x" }] } };
const { quickPlay, downloads } = vm.runInNewContext(`
  const describeStream = () => ({}), watchParty = { streamHints: () => ({}) }, Date = { now: () => world.now };
  const downloads = { addonsFor: async () => world.addons.map((transportUrl) => ({ transportUrl })),
    fetchJson: async () => { world.fetches++; if (!world.answer) throw new Error("down"); return world.answer; },
    ${cut("    answers: new Map(),\n    addonJson(", "    async streams(type, videoId, fresh")} };
  const quickPlay = { ${cut("    KEEP: 10 * 60 * 1000,", "    async serverUp() {")} };
  ({ quickPlay, downloads })`, { world, setTimeout: () => 0 });
const film = { type: "movie", id: "tt1", videoId: "tt1" };
const showing = (n, loading = false, id = "tt1") => ({ selected: { metaPath: { id }, streamPath: { id } }, streams: [
  { addon: { transportUrl: "https://a/manifest.json" }, content: { type: "Ready", content: Array.from({ length: n }, (_, i) => ({ url: `https://v/${i}`, deepLinks: { player: `#/player/${i}` } })) } },
  ...(loading ? [{ content: { type: "Loading" } }] : [])] });
const found = async (state, video = film) => { const p = await quickPlay.gather(video, state); return p && [p.items.length, p.settled]; };
assert.equal(await found(showing(3, false, "tt2")), null, "another title's page");
assert.deepEqual(await found(showing(2, true)), [2, false]);
assert.deepEqual(await found(showing(0, true)), [2, false], "what had arrived is kept too, still searching");
assert.deepEqual(await found(showing(3)), [3, true]);
assert.deepEqual(await found(showing(0, true)), [3, true], "opened again: there at once");
assert.deepEqual(await found(null), [3, true], "even before the page is there");
assert.deepEqual(await found(showing(1)), [1, true], "a newer answer replaces them");
assert.equal(await found(null, { ...film, id: "tmdb:1" }), null, "links to another copy of the title aren't used");
world.addons.push("https://b/manifest.json");
assert.equal(await found(null), null, "another addon installed: asked again");
world.addons.pop();
world.now = 11 * 60 * 1000;
assert.equal(await found(null), null, "not kept for long");
await Promise.all([downloads.addonJson("u"), downloads.addonJson("u")]);
await downloads.addonJson("u");
assert.equal(world.fetches, 1, "an addon is asked once");
await downloads.addonJson("u", 1000, true);
assert.equal(world.fetches, 2, "or again on demand");
world.answer = { streams: [] };
await downloads.addonJson("empty"); await downloads.addonJson("empty");
assert.equal(world.fetches, 4, "nothing found isn't kept");
world.answer = null;
await assert.rejects(downloads.addonJson("down")); await assert.rejects(downloads.addonJson("down"));
assert.equal(world.fetches, 6, "nor is an error");
console.log("PASS keeps a title's streams, so it doesn't search twice");
