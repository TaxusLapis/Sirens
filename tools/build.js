// Baut release/Sirens Audio.amxd und release/Sirens MIDI.amxd. Aufruf: node tools/build.js
// Ein .amxd ist ein Max-Patcher (JSON) in einem kleinen Binär-Container; eingebettete Dateien
// (hier die Wildheits-Icons) liegen im selben Container, wie bei einem in Max „eingefrorenen“ Gerät.
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p));
const ICONS = ["panda", "moodeng", "mandrake"]; // Stufe 1–3, je ein Knopf mit calm (aus) und threat (an)
const PICTURES = ICONS.flatMap((n) => [n + "_calm.png", n + "_threat.png"]);

// ---------- Patcher-Bausteine ----------
let nextId = 1;
const boxes = [], lines = [], parameters = {};

function box(attrs) {
  const id = "obj-" + nextId++;
  boxes.push({ box: Object.assign({ id, fontname: "Arial Bold", fontsize: 10.0 }, attrs) });
  return id;
}
const obj = (text, rect, ins, outs, outlettype) =>
  box({ maxclass: "newobj", text, numinlets: ins, numoutlets: outs, outlettype: outlettype || Array(outs).fill(""), patching_rect: rect });
const msg = (text, rect) => box({ maxclass: "message", text, numinlets: 2, numoutlets: 1, outlettype: [""], patching_rect: rect });
function label(text, pres, extra) {
  return box(Object.assign({ maxclass: "comment", text, numinlets: 1, numoutlets: 0,
    patching_rect: [pres[0] + 600, pres[1], pres[2], pres[3]], presentation: 1, presentation_rect: pres }, extra));
}
function link(src, dst, outlet = 0, inlet = 0) {
  lines.push({ patchline: { source: [src, outlet], destination: [dst, inlet] } });
}
// Live-Bedienelement mit gespeichertem, automatisierbarem Parameter.
function param(maxclass, name, short, rect, pres, valueof, extra) {
  const id = box(Object.assign({
    maxclass, varname: name, parameter_enable: 1, presentation: 1, presentation_rect: pres, patching_rect: rect,
    saved_attribute_attributes: { valueof: Object.assign({
      parameter_longname: name, parameter_shortname: short, parameter_linknames: 1, parameter_initial_enable: 1,
    }, valueof) },
  }, extra));
  parameters[id] = [name, short, 0];
  return id;
}
const enumParam = (name, short, items, init, rect, pres, extra, valueofExtra) =>
  param("live.tab", name, short, rect, pres, Object.assign({
    parameter_type: 2, parameter_enum: items, parameter_mmax: items.length - 1, parameter_initial: [init],
  }, valueofExtra), Object.assign({ numinlets: 1, numoutlets: 3, outlettype: ["", "", "float"],
    num_lines_patching: 1, num_lines_presentation: 1 }, extra));
const intParam = (name, short, lo, hi, init, rect, pres) =>
  param("live.numbox", name, short, rect, pres, {
    parameter_type: 1, parameter_mmin: lo, parameter_mmax: hi, parameter_initial: [init], parameter_unitstyle: 0,
  }, { numinlets: 1, numoutlets: 2, outlettype: ["", "float"] });

function buildPatcher(kind, code) {
  nextId = 1; boxes.length = 0; lines.length = 0;
  for (const k of Object.keys(parameters)) delete parameters[k];
  const title = kind === "midi" ? "SIRENS MIDI" : "SIRENS AUDIO";

  // Signalweg: Sirens selbst lässt alles unverändert durch.
  if (kind === "midi") {
    const i = obj("midiin", [20, 20, 45, 20], 1, 1, ["int"]);
    const o = obj("midiout", [20, 60, 52, 20], 1, 0);
    link(i, o);
  } else {
    const i = obj("plugin~", [20, 20, 53, 20], 2, 2, ["signal", "signal"]);
    const o = obj("plugout~", [20, 60, 53, 20], 2, 2, ["signal", "signal"]);
    link(i, o, 0, 0); link(i, o, 1, 1);
  }

  const js = box({ maxclass: "v8.codebox", code, filename: "none", fontname: "Menlo", fontsize: 12.0,
    numinlets: 1, numoutlets: 1, outlettype: [""], patching_rect: [20, 420, 400, 120],
    saved_object_attributes: { parameter_enable: 0 } });

  // Start: erst init, dann alle Regler ihren Wert erneut senden lassen.
  const dev = obj("live.thisdevice", [20, 110, 90, 20], 1, 3, ["bang", "int", "int"]);
  const trig = obj("t b b", [20, 140, 40, 20], 1, 2, ["bang", "bang"]);
  const init = msg("init", [60, 170, 32, 20]);
  link(dev, trig); link(trig, init, 1); link(init, js);

  function wire(id, prefix, y) { // Regler -> "prefix wert" -> v8; Startknall -> Regler
    const p = obj("prepend " + prefix, [200, y, 110, 20], 1, 1);
    link(id, p); link(p, js); link(trig, id, 0, 0);
  }

  label(title, [8, 3, 120, 16], { fontsize: 11.0 });

  // Spalte 1: Würfeln und Wildheit
  const rollBtn = param("live.button", "Roll", "Würfeln", [120, 210, 30, 30], [8, 22, 30, 30],
    { parameter_type: 2, parameter_enum: ["off", "on"], parameter_mmax: 1, parameter_initial: [0] },
    { numinlets: 1, numoutlets: 1, outlettype: ["bang"] });
  label("Kette würfeln", [42, 30, 90, 16]);
  const rollMsg = msg("roll", [120, 250, 30, 20]); link(rollBtn, rollMsg); link(rollMsg, js);
  const parBtn = param("live.button", "RollParams", "Parameter", [160, 210, 20, 20], [13, 58, 20, 20],
    { parameter_type: 2, parameter_enum: ["off", "on"], parameter_mmax: 1, parameter_initial: [0] },
    { numinlets: 1, numoutlets: 1, outlettype: ["bang"] });
  label("Nur Parameter", [42, 60, 90, 16]);
  const parMsg = msg("rollparams", [160, 250, 70, 20]); link(parBtn, parMsg); link(parMsg, js);

  // Wildheit: der Schalter (Leise/Wild/Chaos) hält den gespeicherten, automatisierbaren Wert.
  // Darüber drei quadratische Bildfelder; eine unsichtbare Klickfläche auf jedem wählt die Stufe.
  label("Wildheit", [8, 81, 120, 16]);
  const stage = enumParam("Stage", "Wildheit", ["Leise", "Wild", "Chaos"], 0, [200, 20, 132, 15], [8, 142, 132, 15]);
  wire(stage, "stage", 20);
  const stagePics = ICONS.map((icon, i) => box({ maxclass: "fpic", pic: icon + (i === 0 ? "_threat.png" : "_calm.png"),
    autofit: 1, numinlets: 1, numoutlets: 1, outlettype: ["jit_matrix"],
    patching_rect: [200 + i * 50, 300, 42, 42], presentation: 1, presentation_rect: [8 + i * 45, 98, 42, 42] }));
  ICONS.forEach((icon, i) => {
    const hit = box({ maxclass: "ubutton", numinlets: 1, numoutlets: 4, outlettype: ["bang", "bang", "", "int"],
      parameter_enable: 0, patching_rect: [200 + i * 50, 350, 42, 42], presentation: 1, presentation_rect: [8 + i * 45, 98, 42, 42] });
    const pick = msg(String(i), [200 + i * 50, 400, 20, 20]);
    link(hit, pick); link(pick, stage);
  });

  // Spalte 2: Länge, Wiederholungen, Stärke, Bereich
  label("Länge max", [144, 22, 70, 16]);
  wire(intParam("MaxLength", "Länge", 1, 16, 4, [340, 20, 44, 15], [214, 22, 40, 15]), "maxlen", 60);
  label("Wdh. max", [144, 42, 70, 16]);
  wire(intParam("MaxRepeats", "Wdh.", 1, 16, 1, [340, 40, 44, 15], [214, 42, 40, 15]), "maxrep", 80);
  wire(param("live.dial", "Strength", "Stärke", [340, 60, 44, 48], [176, 62, 44, 48], {
    parameter_type: 0, parameter_mmax: 100, parameter_initial: [100], parameter_unitstyle: 5,
  }, { numinlets: 1, numoutlets: 2, outlettype: ["", "float"] }), "strength", 100);
  label("Bereich", [144, 114, 110, 16]);
  wire(enumParam("Scope", "Bereich", ["Eigene", "Alle rechts"], 0, [340, 120, 110, 15], [144, 130, 110, 15]), "scope", 120);

  // Spalte 3: Kette (horizontal, Gerät anklicken), Fixierung, Automatik, Status
  label("Kette (Gerät anklicken, darunter an/aus)", [264, 3, 260, 16]);
  const tabRow = (tabs, rect, pres, extra) => box(Object.assign({ maxclass: "tab", tabs, mode: 0, truncate: 1, rounded: 2,
    fontname: "Arial", fontsize: 9.0, numinlets: 1, numoutlets: 3, outlettype: ["int", "", ""], parameter_enable: 0,
    patching_rect: rect, presentation: 1, presentation_rect: pres }, extra));
  const chain = tabRow(["(leer)"], [480, 20, 368, 20], [264, 20, 368, 20]);
  const sel = obj("prepend select", [480, 50, 90, 20], 1, 1); link(chain, sel); link(sel, js);
  // Bypass: gleich breite Felder unter der Kette; button = Taster, der Zustand steht in der Beschriftung.
  const bypass = tabRow(["-"], [480, 220, 368, 16], [264, 41, 368, 16], { button: 1 });
  const bypassPre = obj("prepend toggle", [480, 245, 90, 20], 1, 1); link(bypass, bypassPre); link(bypassPre, js);
  const all = tabRow(["Kette: keine"], [480, 275, 104, 16], [528, 2, 104, 16], { button: 1 });
  const allPre = obj("prepend toggleall", [480, 300, 100, 20], 1, 1); link(all, allPre); link(allPre, js);

  label("Fixierung", [264, 60, 196, 16]);
  const lock = enumParam("Lock", "Fixierung", ["frei", "Ort", "Anfang", "Ende"], 0, [480, 80, 196, 16], [264, 76, 196, 16],
    {}, { parameter_invisible: 2, parameter_initial_enable: 0 }); // Zustand steckt im Gerätenamen
  const lockPre = obj("prepend lock", [480, 100, 80, 20], 1, 1); link(lock, lockPre); link(lockPre, js);

  label("Automatisch würfeln", [264, 96, 196, 16]);
  wire(enumParam("Auto", "Auto", ["Aus", "An"], 0, [480, 130, 60, 15], [264, 112, 60, 15]), "auto", 140);
  wire(intParam("Interval", "Intervall", 1, 64, 4, [550, 130, 40, 15], [330, 112, 40, 15]), "interval", 160);
  wire(enumParam("Unit", "Einheit", ["Takte", "Sek."], 0, [600, 130, 86, 15], [374, 112, 86, 15]), "unit", 180);

  const status = label("", [264, 132, 368, 32], { fontname: "Arial", linecount: 2 });

  // Rückweg aus v8: Kette beschriften und markieren, Fixierung, Statuszeile, Wildheitsbilder
  const route = obj("route chain chainsel lockstate info stagepics onstates rackon", [20, 560, 340, 20], 1, 8);
  link(js, route);
  const setTabs = obj("prepend tabs", [20, 590, 80, 20], 1, 1); link(route, setTabs, 0); link(setTabs, chain);
  const setChain = obj("prepend set", [110, 590, 70, 20], 1, 1); link(route, setChain, 1); link(setChain, chain);
  const setLock = obj("prepend set", [190, 590, 70, 20], 1, 1); link(route, setLock, 2); link(setLock, lock);
  const setInfo = obj("prepend set", [270, 590, 70, 20], 1, 1); link(route, setInfo, 3); link(setInfo, status);
  const unpack = obj("unpack s s s", [350, 590, 80, 20], 1, 3, ["", "", ""]); link(route, unpack, 4);
  const setBypass = obj("prepend tabs", [600, 590, 80, 20], 1, 1); link(route, setBypass, 5); link(setBypass, bypass);
  const setAll = obj("prepend tabs", [690, 590, 80, 20], 1, 1); link(route, setAll, 6); link(setAll, all);
  stagePics.forEach((pic, i) => {
    const set = obj("prepend pic", [350 + i * 75, 620, 70, 20], 1, 1); link(unpack, set, i); link(set, pic);
  });

  return {
    patcher: {
      fileversion: 1,
      appversion: { major: 9, minor: 0, revision: 8, architecture: "x64", modernui: 1 },
      classnamespace: "box",
      rect: [100, 100, 900, 700],
      openrect: [0, 0, 0, 169],
      openinpresentation: 1,
      default_fontsize: 10.0, default_fontface: 0, default_fontname: "Arial Bold",
      gridsize: [8, 8], devicewidth: 640.0,
      description: "Würfelt eine zufällige Kette aus Ableton-Werkseffekten.",
      boxes, lines, parameters,
      dependency_cache: PICTURES.map((name) => ({ name, bootpath: "", type: "PNG ", implicit: 1 })),
      latency: 0, is_mpe: 0,
      project: { version: 1, amxdtype: kind === "midi" ? 0x6d6d6d6d : 0x61616161, readonly: 0,
        contents: { patchers: {}, media: {} }, layout: {}, searchpath: {}, detailsvisible: 0 },
    },
  };
}

// ---------- Container schreiben ----------
const be32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const le32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const chunk = (tag, body) => Buffer.concat([Buffer.from(tag, "latin1"), be32(body.length + 8), body]);
const padName = (s) => { const b = Buffer.from(s, "utf8"); return Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]); };

function amxd(kind, fileName, patcherJson, files) {
  const entries = [{ name: fileName, type: "JSON", data: Buffer.from(patcherJson + "\n\0", "utf8"), flag: 0x11 }]
    .concat(files.map((f) => ({ name: f.name, type: f.type, data: f.data, flag: 0 })));
  let offset = 16;
  const dir = entries.map((e) => {
    const d = chunk("dire", Buffer.concat([
      chunk("type", Buffer.from(e.type, "latin1")), chunk("fnam", padName(e.name)),
      chunk("sz32", be32(e.data.length)), chunk("of32", be32(offset)),
      chunk("vers", be32(0)), chunk("flag", be32(e.flag)), chunk("mdat", be32(0)),
    ]));
    offset += e.data.length;
    return d;
  });
  const container = Buffer.concat([Buffer.from("mx@c"), be32(16), be32(0), be32(offset),
    ...entries.map((e) => e.data), chunk("dlst", Buffer.concat(dir))]);
  return Buffer.concat([Buffer.from("ampf"), le32(4), Buffer.from(kind === "midi" ? "mmmm" : "aaaa"),
    Buffer.from("meta"), le32(4), le32(7), Buffer.from("ptch"), le32(container.length), container]);
}

const source = read("src", "core.js").toString() + "\n" + read("src", "live.js").toString();
fs.mkdirSync(path.join(ROOT, "release"), { recursive: true });
for (const kind of ["audio", "midi"]) {
  const code = source.replace(/var KIND = "__KIND__";/, `var KIND = "${kind}";`);
  if (code === source) throw new Error("KIND-Platzhalter nicht gefunden");
  const name = `Sirens ${kind === "midi" ? "MIDI" : "Audio"}.amxd`;
  const json = JSON.stringify(buildPatcher(kind, code), null, "\t");
  const pics = PICTURES.map((p) => ({ name: p, type: "PNG ", data: read("art", p) }));
  fs.writeFileSync(path.join(ROOT, "release", name), amxd(kind, name, json, pics));
  console.log("geschrieben: release/" + name);
}
