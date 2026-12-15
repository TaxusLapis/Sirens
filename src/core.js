// Sirens – reine Würfel-Logik ohne Ableton-Abhängigkeit (in Node testbar).
// Wird beim Bauen zusammen mit live.js in das v8.codebox-Objekt der Geräte kopiert.

// Native Live-12.3-Werkseffekte, die Track.insert_device einfügen kann.
// Weggelassen: Racks (leer ohne Wirkung), Max-for-Live-Geräte (Align Delay, LFO, …), die
// insert_device nicht kann, und External Audio Effect, weil er Audio an die Hardware schickt.
var AUDIO_EFFECTS = [
  "Amp", "Auto Filter", "Auto Pan-Tremolo", "Auto Shift", "Beat Repeat", "Cabinet",
  "Channel EQ", "Chorus-Ensemble", "Compressor", "Corpus", "Delay", "Drum Buss",
  "Dynamic Tube", "EQ Eight", "EQ Three", "Echo", "Erosion", "Filter Delay", "Gate",
  "Glue Compressor", "Grain Delay", "Hybrid Reverb", "Limiter", "Looper",
  "Multiband Dynamics", "Overdrive", "Pedal", "Phaser-Flanger", "Redux", "Resonators",
  "Reverb", "Roar", "Saturator", "Shifter", "Spectral Resonator", "Spectral Time",
  "Spectrum", "Tuner", "Utility", "Vinyl Distortion", "Vocoder"
];
var MIDI_EFFECTS = [
  "Arpeggiator", "CC Control", "Chord", "Note Length", "Pitch", "Random", "Velocity"  // Scale bewusst nicht (Wunsch des Nutzers)
];
var SAFETY_LIMITER = "Limiter";
// Effekte, die oft ganz stumm schalten (Gate-Modus, fehlender Träger, Schwelle, Aufnahmezustand);
// in den Stufen Leise und Wild nicht im Pool.
var QUIET_EFFECTS = ["Beat Repeat", "Gate", "Looper", "Vocoder"];

function poolFor(pool, stage) {
  return stage < 3 ? pool.filter(function (n) { return QUIET_EFFECTS.indexOf(n) < 0; }) : pool;
}

// Marker im Gerätenamen, z. B. "Echo [S]" oder "Reverb [S<]".
//   S = von Sirens eingefügt, L = Schutz-Limiter, R = Gruppe (Rack), in der die Kette liegt,
//   = fixiert an Ort und Stelle, < fixiert am Anfang, > fixiert am Ende.
var TAG_RE = /^(.*?)\s\[([SLR=<>]+)\]$/;
var RACK_NAME = "Sirens-Kette [SR]";
var LOCKS = ["", "=", "<", ">"]; // Reihenfolge wie der Fixierungs-Schalter

function parseName(name) {
  var m = TAG_RE.exec(name);
  if (!m) return { base: name, managed: false, limiter: false, rack: false, lock: "" };
  var f = m[2];
  var lock = f.indexOf("<") >= 0 ? "<" : f.indexOf(">") >= 0 ? ">" : f.indexOf("=") >= 0 ? "=" : "";
  var managed = f.indexOf("S") >= 0;
  return { base: m[1], managed: managed, limiter: f.indexOf("L") >= 0, rack: managed && f.indexOf("R") >= 0, lock: lock };
}

function formatName(info) {
  var f = (info.managed ? "S" : "") + (info.limiter ? "L" : "") + (info.lock || "");
  return f ? info.base + " [" + f + "]" : info.base;
}

// Beschriftung eines Platzes in der horizontalen Kettenauswahl, z. B. "2 Echo <".
function chainLabel(info, i) {
  return (i + 1) + " " + info.base + (info.lock ? " " + info.lock : "");
}

function randInt(lo, hi, rng) { // beide Grenzen inklusive
  return lo + Math.floor(rng() * (hi - lo + 1));
}

// Zieht n Effekte aus dem Pool, keiner öfter als maxRep-mal.
function pickEffects(pool, n, maxRep, rng) {
  var counts = {}, out = [];
  for (var i = 0; i < n; i++) {
    var free = pool.filter(function (e) { return (counts[e] || 0) < maxRep; });
    if (!free.length) break; // Pool erschöpft: Kette wird kürzer
    var e = free[randInt(0, free.length - 1, rng)];
    counts[e] = (counts[e] || 0) + 1;
    out.push(e);
  }
  return out;
}

// Was darf ersetzt werden? scope 0 = nur eigene (S), 1 = alle rechts von Sirens.
// Fixierte Geräte bleiben immer; der Schutz-Limiter wird immer neu gesetzt.
function isRemovable(info, scope) {
  if (info.limiter) return true;
  if (info.lock) return false;
  return scope === 1 || info.managed;
}

// Plant die neue Reihenfolge der Kette in der Sirens-Gruppe.
// items: [{id, info}] in aktueller Reihenfolge; newNames: neu einzufügende Effekte.
// Ergebnis: remove = zu löschende ids, order = [{id}|{insert:name, limiter?}] Ziel-Reihenfolge.
function planLayout(items, newNames, scope, wantLimiter) {
  var remove = [], starts = [], ends = [], inPlace = [];
  items.forEach(function (it, idx) {
    if (isRemovable(it.info, scope)) { remove.push(it.id); return; }
    var lock = it.info.lock || "="; // nicht ersetzbar und nicht fixiert: bleibt, wo es ist
    if (lock === "<") starts.push({ id: it.id });
    else if (lock === ">") ends.push({ id: it.id });
    else inPlace.push({ id: it.id, slot: idx });
  });
  var middle = new Array(newNames.length + inPlace.length);
  // Wunschplatz halten, aber Reihenfolge wahren und rechts Platz für die übrigen lassen.
  var prev = -1;
  inPlace.forEach(function (it, i) {
    var p = Math.max(it.slot - starts.length, prev + 1);
    p = Math.min(p, middle.length - (inPlace.length - i));
    middle[p] = { id: it.id };
    prev = p;
  });
  var k = 0;
  for (var i = 0; i < middle.length; i++) if (!middle[i]) middle[i] = { insert: newNames[k++] };
  var order = starts.concat(middle, ends);
  if (wantLimiter) order.push({ insert: SAFETY_LIMITER, limiter: true });
  return { remove: remove, order: order };
}

// Parameter, die laut werden können; in Stufe 1 nie über ihren Standardwert.
var RISKY_RE = /gain|volume|\bvol\b|output|\bout\b|drive|feedback|level|boost|makeup/i;
var LEVEL_RE = /gain|volume|\bvol\b|output|\bout\b|level|makeup/i; // Pegel: zu weit unten = Stille
var MUTE_RE = /\bmute\b/i;

// Neuer Wert für einen Parameter. p: {name, min, max, value, quantized, defaultValue}
// stage 1 = gezähmt, 2/3 = voll zufällig; strength 0…1 mischt zwischen aktuell und Zufall.
function randomValue(p, strength, stage, rng) {
  var lo = p.min, hi = p.max;
  if (stage < 3 && MUTE_RE.test(p.name)) return p.min; // Stummschalter bleibt aus
  if (stage < 3 && LEVEL_RE.test(p.name)) { // Pegel höchstens ein Viertel des Wegs unter den Standardwert
    var ref = p.defaultValue != null ? p.defaultValue : p.value;
    lo = Math.max(lo, ref - (ref - lo) / 4);
  }
  if (stage === 1 && RISKY_RE.test(p.name)) {
    var cap = p.defaultValue != null ? p.defaultValue : p.value;
    hi = Math.max(lo, Math.min(hi, cap));
  }
  var target = p.quantized ? randInt(Math.round(lo), Math.round(hi), rng) : lo + rng() * (hi - lo);
  var v = p.value + (target - p.value) * strength;
  if (p.quantized) v = Math.round(v);
  return Math.min(hi, Math.max(lo, v));
}

function shouldRandomize(p) {
  return p.name !== "Device On" && p.state !== 2 && p.isEnabled !== false;
}

if (typeof module !== "undefined") {
  module.exports = {
    AUDIO_EFFECTS: AUDIO_EFFECTS, MIDI_EFFECTS: MIDI_EFFECTS, SAFETY_LIMITER: SAFETY_LIMITER, LOCKS: LOCKS, poolFor: poolFor,
    RACK_NAME: RACK_NAME, parseName: parseName, formatName: formatName, chainLabel: chainLabel, randInt: randInt, pickEffects: pickEffects,
    isRemovable: isRemovable, planLayout: planLayout, randomValue: randomValue, shouldRandomize: shouldRandomize
  };
}
