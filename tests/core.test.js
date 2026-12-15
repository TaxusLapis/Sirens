// Aufruf: node --test tests
const test = require("node:test");
const assert = require("node:assert/strict");
const c = require("../src/core.js");

function seq(...vals) { let i = 0; return () => vals[i++ % vals.length]; }
const item = (id, name) => ({ id, info: c.parseName(name) });

test("Namensmarker hin und zurück", () => {
  assert.deepEqual(c.parseName("Echo"), { base: "Echo", managed: false, limiter: false, rack: false, lock: "" });
  assert.deepEqual(c.parseName("Echo [S<]"), { base: "Echo", managed: true, limiter: false, rack: false, lock: "<" });
  assert.equal(c.parseName("My [Rack]").base, "My [Rack]"); // fremde Klammern bleiben Name
  for (const n of ["Echo", "Echo [S]", "Reverb [=]", "Limiter [SL]", "Pitch [S>]"])
    assert.equal(c.formatName(c.parseName(n)), n);
});

test("pickEffects hält maxRep ein und kürzt bei erschöpftem Pool", () => {
  const r = c.pickEffects(["A", "B"], 10, 2, Math.random);
  assert.equal(r.length, 4);
  assert.equal(r.filter((x) => x === "A").length, 2);
  assert.deepEqual(c.pickEffects(["A"], 3, 1, Math.random), ["A"]);
  for (let i = 0; i < 200; i++) {
    const s = c.pickEffects(c.AUDIO_EFFECTS, 16, 1, Math.random);
    assert.equal(new Set(s).size, s.length);
  }
});

test("randInt deckt beide Grenzen ab", () => {
  assert.equal(c.randInt(1, 16, () => 0), 1);
  assert.equal(c.randInt(1, 16, () => 0.9999), 16);
});

test("planLayout: nur eigene ersetzen, Fremdgeräte bleiben an ihrem Platz", () => {
  const items = [item(1, "Echo [S]"), item(2, "Mein EQ"), item(3, "Reverb [S]"), item(4, "Limiter [SL]")];
  const p = c.planLayout(items, ["X", "Y"], 0, true);
  assert.deepEqual(p.remove, [1, 3, 4]);
  assert.deepEqual(p.order, [{ insert: "X" }, { id: 2 }, { insert: "Y" }, { insert: "Limiter", limiter: true }]);
});

test("planLayout: alle ersetzen, Fixierungen Anfang/Ort/Ende", () => {
  const items = [item(1, "A"), item(2, "B [>]"), item(3, "C [=]"), item(4, "D [S<]"), item(5, "E")];
  const p = c.planLayout(items, ["N1", "N2", "N3"], 1, false);
  assert.deepEqual(p.remove, [1, 5]);
  // D an den Anfang, C bleibt auf Platz 3 (Index 2), B ans Ende
  assert.deepEqual(p.order, [{ id: 4 }, { insert: "N1" }, { id: 3 }, { insert: "N2" }, { insert: "N3" }, { id: 2 }]);
});

test("planLayout: Ort-Fixierung jenseits der neuen Kettenlänge rutscht nach vorn", () => {
  const items = [item(1, "A"), item(2, "B"), item(3, "C"), item(4, "D [=]"), item(5, "E [=]")];
  const p = c.planLayout(items, ["N"], 1, false);
  assert.deepEqual(p.order, [{ insert: "N" }, { id: 4 }, { id: 5 }]);
});

test("randomValue: Stufe 1 begrenzt laute Parameter, Stärke 0 ändert nichts", () => {
  const gain = { name: "Output Gain", min: -36, max: 36, value: 0, defaultValue: 0, quantized: false };
  for (let i = 0; i < 500; i++) assert.ok(c.randomValue(gain, 1, 1, Math.random) <= 0);
  assert.equal(c.randomValue(gain, 1, 2, () => 0.9999) > 30, true);
  assert.equal(c.randomValue(gain, 0, 3, Math.random), 0);
  const q = { name: "Mode", min: 0, max: 3, value: 1, quantized: true };
  for (let i = 0; i < 200; i++) assert.ok(Number.isInteger(c.randomValue(q, 1, 3, Math.random)));
  assert.equal(c.randomValue({ ...gain, value: 20 }, 0.5, 3, seq(0)), -8); // 20 halb Richtung -36
});

test("Stufen 1–2 vermeiden Stille: Pegel nicht tief, Mute aus, keine stummen Effekte", () => {
  const gain = { name: "Gain", min: -36, max: 36, value: 0, defaultValue: 0, quantized: false };
  for (let i = 0; i < 300; i++) assert.ok(c.randomValue(gain, 1, 2, Math.random) >= -9);
  assert.equal(c.randomValue(gain, 1, 3, seq(0)), -36); // Chaos: ohne Schutz
  const mute = { name: "Mute", min: 0, max: 1, value: 1, quantized: true };
  assert.equal(c.randomValue(mute, 1, 1, seq(0.99)), 0);
  assert.ok(!c.poolFor(c.AUDIO_EFFECTS, 2).includes("Gate"));
  assert.ok(c.poolFor(c.AUDIO_EFFECTS, 3).includes("Gate"));
  assert.ok(!c.MIDI_EFFECTS.includes("Scale"));
});

test("Gruppe wird nur am Sirens-Zeichen erkannt", () => {
  assert.equal(c.parseName(c.RACK_NAME).rack, true);
  assert.equal(c.parseName("Reverb [R]").rack, false); // Namenszusatz des Nutzers
});

test("shouldRandomize überspringt Device On und gesperrte Parameter", () => {
  assert.equal(c.shouldRandomize({ name: "Device On", state: 0 }), false);
  assert.equal(c.shouldRandomize({ name: "Freq", state: 2 }), false);
  assert.equal(c.shouldRandomize({ name: "Freq", state: 0, isEnabled: true }), true);
});
