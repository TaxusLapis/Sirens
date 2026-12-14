// Sirens – Anbindung an Ableton Live (Live Object Model). Läuft im v8.codebox des Geräts,
// direkt hinter core.js. build.js setzt KIND auf "audio" oder "midi".
inlets = 1;
outlets = 1;

var KIND = "__KIND__";
var POOL = KIND === "midi" ? MIDI_EFFECTS : AUDIO_EFFECTS;
var EFFECT_TYPE = KIND === "midi" ? 4 : 2; // Device.type: 2 = Audio-Effekt, 4 = MIDI-Effekt

var settings = { maxlen: 4, maxrep: 1, strength: 1, stage: 1, scope: 0, auto: 0, unit: 0, interval: 4 };
var ready = false, busy = false, tooOld = false, selectedId = 0, menuIds = [];
var rollTask = null, paramTask = null, refreshTask = null, timerTask = null;
var deviceObserver = null, timeObserver = null, lastBlock = null;

// ---------- Hilfen ----------
function obj(id) { return new LiveAPI("id " + id); }
function idsOf(list) { // ["id", 3, "id", 7] -> [3, 7]
  var out = [];
  for (var i = 0; i < list.length; i++) if (list[i] === "id") out.push(Number(list[i + 1]));
  return out;
}
function str(api, prop) { return String(api.getstring(prop)).replace(/^"(.*)"$/, "$1"); }
function num(api, prop) { return Number(api.get(prop)); }
function info(text) { outlet(0, "info", text); }

// Bereich rechts von Sirens: alle direkt folgenden Geräte desselben Effekt-Typs.
function region() {
  var me = new LiveAPI("this_device");
  var parent = new LiveAPI("this_device canonical_parent");
  var ids = idsOf(parent.get("devices"));
  var at = ids.indexOf(Number(me.id));
  if (at < 0) return null;
  var items = [];
  for (var i = at + 1; i < ids.length; i++) {
    var d = obj(ids[i]);
    if (num(d, "type") !== EFFECT_TYPE) break; // z. B. Instrument hinter Sirens MIDI
    items.push({ id: ids[i], info: parseName(str(d, "name")) });
  }
  return { parent: parent, start: at + 1, items: items };
}

function deviceIds(parent) { return idsOf(parent.get("devices")); }

function randomizeDevice(id) {
  idsOf(obj(id).get("parameters")).forEach(function (pid) {
    var p = obj(pid);
    var q = {
      name: str(p, "name"), min: num(p, "min"), max: num(p, "max"), value: num(p, "value"),
      quantized: num(p, "is_quantized") === 1, state: num(p, "state"), isEnabled: num(p, "is_enabled") === 1
    };
    if (!shouldRandomize(q)) return;
    if (!q.quantized) q.defaultValue = num(p, "default_value");
    p.set("value", randomValue(q, settings.strength, settings.stage, Math.random));
  });
}

function insertAt(parent, entry, index) {
  var before = deviceIds(parent).length;
  try { parent.call("insert_device", entry.insert, index); } catch (e) { /* unten geprüft */ }
  var ids = deviceIds(parent);
  if (ids.length === before) { info(entry.insert + " ließ sich nicht einfügen"); return false; }
  var d = obj(ids[index]);
  d.set("name", formatName({ base: str(d, "name"), managed: true, limiter: !!entry.limiter, lock: "" }));
  if (!entry.limiter) randomizeDevice(ids[index]);
  return true;
}

// ---------- Würfeln ----------
function doRoll() {
  if (tooOld) return info("Kette würfeln braucht Live 12.3 oder neuer");
  var r = region();
  if (!r) return;
  busy = true;
  var n = randInt(1, settings.maxlen, Math.random);
  var names = pickEffects(POOL, n, Math.min(settings.maxrep, settings.maxlen), Math.random);
  var plan = planLayout(r.items, names, settings.scope, KIND === "audio" && settings.stage < 3);
  for (var i = r.items.length - 1; i >= 0; i--) // von rechts löschen, damit Indizes stimmen
    if (plan.remove.indexOf(r.items[i].id) >= 0) r.parent.call("delete_device", r.start + i);
  var pos = r.start;
  plan.order.forEach(function (entry) {
    if (entry.insert) { if (insertAt(r.parent, entry, pos)) pos++; return; }
    // Fixierte Geräte rücken nur nach links (alles davor ist schon fertig).
    if (deviceIds(r.parent).indexOf(entry.id) !== pos)
      new LiveAPI("live_set").call("move_device", "id", entry.id, "id", Number(r.parent.id), pos);
    pos++;
  });
  busy = false;
  info(names.length + " Effekte gewürfelt");
  refresh();
}

function doRollParams() {
  var r = region();
  if (!r) return;
  var count = 0;
  r.items.forEach(function (it) {
    if (!it.info.limiter && isRemovable(it.info, settings.scope)) { randomizeDevice(it.id); count++; }
  });
  info("Parameter von " + count + " Geräten neu");
}

// Änderungen am Set nie direkt aus einer Live-Benachrichtigung heraus: über Task entkoppeln.
function roll() { if (ready) rollTask.schedule(0); }
function rollparams() { if (ready) paramTask.schedule(0); }

// ---------- Anzeige und Fixierung ----------
function refresh() {
  if (!ready || busy) return;
  var r = region();
  if (!r) return;
  menuIds = r.items.map(function (it) { return it.id; });
  outlet(0, "menu", "clear");
  r.items.forEach(function (it, i) {
    outlet(0, "menu", "append", (i + 1) + "  " + formatName(it.info));
  });
  var sel = menuIds.indexOf(selectedId);
  if (sel < 0) { sel = 0; selectedId = menuIds.length ? menuIds[0] : 0; }
  if (menuIds.length) outlet(0, "menu", "set", sel);
  sendLockState();
}

function sendLockState() {
  if (!selectedId) return outlet(0, "lockstate", 0);
  outlet(0, "lockstate", Math.max(0, LOCKS.indexOf(parseName(str(obj(selectedId), "name")).lock)));
}

function select(i) { selectedId = menuIds[i] || 0; if (ready) sendLockState(); }

function lock(k) {
  if (!ready || !selectedId) return;
  var d = obj(selectedId);
  var parsed = parseName(str(d, "name"));
  parsed.lock = LOCKS[k] || "";
  d.set("name", formatName(parsed));
  refresh();
}

// ---------- Einstellungen aus der Oberfläche ----------
function maxlen(v) { settings.maxlen = Math.max(1, Math.round(v)); }
function maxrep(v) { settings.maxrep = Math.max(1, Math.round(v)); }
function strength(v) { settings.strength = Math.max(0, Math.min(1, v / 100)); }
function stage(v) { // Schalter liefert 0..2; nur der Knopf der gewählten Stufe ist an (zeigt „threat“)
  settings.stage = Math.round(v) + 1;
  var s = settings.stage - 1;
  outlet(0, ["stagebtns", s === 0 ? 1 : 0, s === 1 ? 1 : 0, s === 2 ? 1 : 0]);
}
function scope(v) { settings.scope = Math.round(v); }
function auto(v) { settings.auto = v ? 1 : 0; restartTimer(); }
function unit(v) { settings.unit = Math.round(v); restartTimer(); } // 0 = Takte, 1 = Sekunden
function interval(v) { settings.interval = Math.max(1, Math.round(v)); restartTimer(); }

// ---------- Zeitsteuerung ----------
function restartTimer() {
  if (!ready) return;
  timerTask.cancel();
  lastBlock = null; // Takt-Modus wertet die Songzeit-Beobachtung in onSongTime aus
  if (settings.auto && settings.unit === 1) {
    timerTask.interval = settings.interval * 1000;
    timerTask.repeat(-1, timerTask.interval); // erst nach einem Intervall, nicht sofort
  }
}

function onSongTime(args) {
  if (!settings.auto || settings.unit !== 0 || args[0] !== "current_song_time") return;
  var song = new LiveAPI("live_set");
  var barBeats = num(song, "signature_numerator") * 4 / num(song, "signature_denominator");
  var block = Math.floor(Number(args[1]) / (barBeats * settings.interval));
  if (lastBlock !== null && block !== lastBlock) roll();
  lastBlock = block;
}

// ---------- Start ----------
function init() { // kommt von live.thisdevice, erst dann ist die Live-API nutzbar
  rollTask = new Task(doRoll);
  paramTask = new Task(doRollParams);
  refreshTask = new Task(refresh);
  timerTask = new Task(doRoll);
  timeObserver = new LiveAPI(onSongTime, "live_set");
  timeObserver.property = "current_song_time";
  deviceObserver = new LiveAPI(function () { if (ready) refreshTask.schedule(0); }, "this_device canonical_parent");
  deviceObserver.property = "devices";
  var app = new LiveAPI("live_app"); // insert_device gibt es erst ab Live 12.3
  var major = Number(app.call("get_major_version")), minor = Number(app.call("get_minor_version"));
  tooOld = major < 12 || (major === 12 && minor < 3);
  ready = true;
  refresh();
  restartTimer();
  if (tooOld) info("Braucht Live 12.3 oder neuer (läuft: " + major + "." + minor + ")");
}
