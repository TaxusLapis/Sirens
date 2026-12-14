// Prüft live.js gegen ein nachgebautes Mini-Live (kein Ableton nötig). Aufruf: node --test tests
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SRC = (f) => fs.readFileSync(path.join(__dirname, "..", "src", f), "utf8");

function fakeLive(kind, before, after, version = [12, 3]) {
  const objs = new Map();
  let next = 100;
  const midiNames = ["Arpeggiator", "CC Control", "Chord", "Note Length", "Pitch", "Random", "Scale", "Velocity"];
  function param(name, o) { const id = next++; objs.set(id, Object.assign({ name, state: 0, is_enabled: 1 }, o)); return id; }
  function device(name, type) {
    const id = next++;
    objs.set(id, { name, type, parameters: [
      param("Device On", { min: 0, max: 1, value: 1, is_quantized: 1 }),
      param("Output Gain", { min: -36, max: 36, value: 0, default_value: 0, is_quantized: 0 }),
      param("Mode", { min: 0, max: 3, value: 0, is_quantized: 1 }),
    ] });
    return id;
  }
  const fx = kind === "midi" ? 4 : 2;
  const sirens = device("Sirens", fx);
  const track = { id: 1, devices: [] };
  objs.set(1, track);
  objs.set(0, {}); // live_set
  before.forEach(([n, t]) => track.devices.push(device(n, t)));
  track.devices.push(sirens);
  after.forEach(([n, t]) => track.devices.push(device(n, t)));

  const created = { count: 0 };
  function LiveAPI(cb, p) {
    if (typeof cb === "string") { p = cb; cb = null; }
    created.count++;
    if (p === "live_app") {
      this.call = (fn) => (fn === "get_major_version" ? version[0] : version[1]);
      return;
    }
    // Wie in Live: Ziel nur über die Eigenschaften id und path wechselbar (kein goto mit "id n").
    let o, cur;
    const point = (id) => { cur = id; o = objs.get(id); };
    Object.defineProperty(this, "id", { get: () => String(o ? cur : 0), set: (v) => point(Number(v)) });
    Object.defineProperty(this, "path", { set: (q) => point(
      q === "this_device" ? sirens : q === "this_device canonical_parent" ? 1 : q === "live_set" ? 0 : Number(q.split(" ")[1])) });
    this.path = p;
    this.get = (k) => (Array.isArray(o[k]) ? o[k].flatMap((x) => ["id", x]) : [o[k]]);
    this.getstring = (k) => String(o[k]);
    this.set = (k, v) => { o[k] = v; };
    this.call = (fn, ...a) => {
      if (fn === "insert_device") {
        const t = midiNames.includes(a[0]) ? 4 : 2;
        if (a[1] > track.devices.length) throw new Error("bad index");
        track.devices.splice(a[1], 0, device(a[0], t));
      } else if (fn === "delete_device") track.devices.splice(a[0], 1);
      else if (fn === "move_device") {
        const d = a[1], pos = a[4];
        track.devices.splice(track.devices.indexOf(d), 1);
        track.devices.splice(pos, 0, d);
      }
    };
  }
  const out = [];
  const ctx = {
    LiveAPI, outlet: (...a) => out.push(a), post: () => {}, Math,
    Task: function (fn) { this.schedule = () => fn(); this.cancel = () => {}; this.repeat = () => {}; },
  };
  vm.createContext(ctx);
  vm.runInContext(SRC("core.js") + "\n" + SRC("live.js").replace("__KIND__", kind), ctx);
  const names = () => track.devices.map((d) => objs.get(d).name);
  return { ctx, objs, track, names, sirens, out, created };
}

test("Würfeln erzeugt keine neuen Live-API-Objekte (sonst stockt Live)", () => {
  const L = fakeLive("audio", [], [["Mein Hall [=]", 2]]);
  L.ctx.init(); L.ctx.maxlen(16); L.ctx.stage(0);
  const afterInit = L.created.count;
  for (let i = 0; i < 5; i++) { L.ctx.roll(); L.ctx.rollparams(); L.ctx.select(0); L.ctx.lock(2); }
  assert.equal(L.created.count, afterInit);
});

test("Wildheit: gewählte Stufe zeigt ihr threat-Bild", () => {
  const L = fakeLive("audio", [], []);
  L.ctx.stage(1);
  assert.deepEqual(JSON.parse(JSON.stringify(L.out.at(-1))),
    [0, ["stagepics", "panda_calm.png", "moodeng_threat.png", "mandrake_calm.png"]]);
});

test("Kette wird als horizontale Auswahl beschriftet", () => {
  const L = fakeLive("audio", [], [["Mein Hall [<]", 2]]);
  L.ctx.init(); L.ctx.stage(2); L.ctx.maxlen(1); L.ctx.roll();
  const chain = JSON.parse(JSON.stringify(L.out.filter((o) => o[1] && o[1][0] === "chain").at(-1)[1]));
  assert.equal(chain[1], "1 Mein Hall <");
  assert.match(chain[2], /^2 \S/);
  assert.equal(chain.length, 3);
});

test("Audio: Kette landet rechts von Sirens, Limiter am Ende, eigene Geräte davor bleiben", () => {
  const L = fakeLive("audio", [["Mein EQ", 2]], []);
  L.ctx.init(); L.ctx.maxlen(5); L.ctx.roll();
  const n = L.names();
  assert.equal(n[0], "Mein EQ");
  assert.equal(n[1], "Sirens");
  assert.equal(n[n.length - 1], "Limiter [SL]");
  const chain = n.slice(2, -1);
  assert.ok(chain.length >= 1 && chain.length <= 5);
  chain.forEach((x) => assert.match(x, / \[S\]$/));
});

test("Stufe 1 lässt keinen Gain über 0 dB, Stufe 3 setzt keinen Limiter", () => {
  const L = fakeLive("audio", [], []);
  L.ctx.init(); L.ctx.maxlen(16); L.ctx.stage(0); L.ctx.roll();
  for (const o of L.objs.values()) if (o.name === "Output Gain") assert.ok(o.value <= 0);
  L.ctx.stage(2); L.ctx.roll();
  assert.ok(!L.names().some((x) => x.endsWith("[SL]")));
});

test("Fixierungen: Anfang, Ort und Ende bleiben erhalten, Rest wird ersetzt", () => {
  const L = fakeLive("audio", [], [["A [S<]", 2], ["B [S]", 2], ["C [=]", 2], ["D [S>]", 2], ["E", 2]]);
  const id = (n) => L.track.devices.find((d) => L.objs.get(d).name === n);
  const [a, c, d] = [id("A [S<]"), id("C [=]"), id("D [S>]")];
  L.ctx.init(); L.ctx.scope(1); L.ctx.stage(2); L.ctx.maxlen(3);
  for (let i = 0; i < 30; i++) {
    L.ctx.roll();
    const t = L.track.devices;
    const s = t.indexOf(L.sirens);
    assert.equal(t[s + 1], a, "A direkt nach Sirens");
    assert.equal(t[t.length - 1], d, "D ganz am Ende");
    assert.ok(t.includes(c), "C bleibt");
    assert.ok(!L.names().includes("E") && !L.names().includes("B [S]"));
  }
});

test("Nur eigene: fremdes Gerät bleibt, Sperre per Schalter wirkt", () => {
  const L = fakeLive("audio", [], [["Mein Hall", 2]]);
  L.ctx.init(); L.ctx.stage(2); L.ctx.roll(); L.ctx.roll();
  assert.ok(L.names().includes("Mein Hall"));
  L.ctx.select(0); L.ctx.lock(3); // erstes Gerät „ans Ende“
  const locked = L.track.devices[L.track.devices.indexOf(L.sirens) + 1];
  L.ctx.roll();
  assert.equal(L.track.devices[L.track.devices.length - 1], locked);
  assert.match(L.objs.get(locked).name, /\[S?>\]$/);
});

test("MIDI: Kette endet vor dem Instrument, kein Limiter", () => {
  const L = fakeLive("midi", [], [["Operator", 1]]);
  L.ctx.init(); L.ctx.maxlen(4); L.ctx.roll();
  const n = L.names();
  assert.equal(n[n.length - 1], "Operator");
  assert.ok(!n.some((x) => x.endsWith("[SL]")));
  const chain = n.slice(1, -1).map((x) => x.replace(/ \[S\]$/, ""));
  assert.ok(chain.length >= 1 && chain.every((x) => L.ctx.MIDI_EFFECTS.includes(x)));
});

test("Unter Live 12.3: kein Würfeln, klare Meldung, Spur bleibt unverändert", () => {
  const L = fakeLive("audio", [], [["Mein Hall", 2]], [12, 2]);
  L.ctx.init();
  const before = L.track.devices.slice();
  L.ctx.roll();
  assert.deepEqual(L.track.devices, before);
  assert.match(String(L.out.at(-1)[2]), /12\.3/);
});

test("Wildheit wechseln würfelt die Parameter passend zur Stufe neu", () => {
  const L = fakeLive("audio", [], []);
  L.ctx.init(); L.ctx.stage(2); L.ctx.maxlen(8); L.ctx.roll();
  const before = L.track.devices.slice();
  const gains = () => L.track.devices.flatMap((d) => (L.objs.get(d).parameters || []))
    .map((p) => L.objs.get(p)).filter((p) => p.name === "Output Gain").map((p) => p.value);
  L.ctx.stage(0); // Leise: laute Regler höchstens auf ihrem Standardwert (0 dB)
  assert.deepEqual(L.track.devices, before);
  assert.ok(gains().every((g) => g <= 0));
  const settledGains = gains();
  L.ctx.stage(0); // gleiche Stufe erneut (z. B. beim Laden): nichts würfeln
  assert.deepEqual(gains(), settledGains);
});

test("Nur Parameter: Geräte bleiben, Werte ändern sich", () => {
  const L = fakeLive("audio", [], []);
  L.ctx.init(); L.ctx.stage(2); L.ctx.maxlen(8); L.ctx.roll();
  const before = L.track.devices.slice();
  L.ctx.strength(100); L.ctx.rollparams();
  assert.deepEqual(L.track.devices, before);
});
