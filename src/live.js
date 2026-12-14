// Sirens – Anbindung an Ableton Live (Live Object Model). Läuft im v8.codebox des Geräts,
// direkt hinter core.js. build.js setzt KIND auf "audio" oder "midi".
inlets = 1;
outlets = 1;

var KIND = "__KIND__";
var POOL = KIND === "midi" ? MIDI_EFFECTS : AUDIO_EFFECTS;
var EFFECT_TYPE = KIND === "midi" ? 4 : 2; // Device.type: 2 = Audio-Effekt, 4 = MIDI-Effekt

var settings = { maxlen: 4, maxrep: 1, strength: 1, stage: 1, scope: 0, auto: 0, unit: 0, interval: 4 };
var ready = false, settled = false, busy = false, tooOld = false, selectedId = 0, chainIds = [];
var rollTask = null, paramTask = null, refreshTask = null, timerTask = null, jobTask = null, jobs = [];
var deviceObserver = null, timeObserver = null, lastBlock = null;
// Wenige, wiederverwendete Live-API-Objekte: Jedes Objekt meldet sich bei Live an und wird bei
// jeder Änderung der Gerätekette benachrichtigt. Tausende davon ließen Live stocken.
var me = null, parent = null, song = null, cur = null, pcur = null;

// ---------- Hilfen ----------
// Ziel wechseln wie Abletons eigener M4L-Code (M4L.chooser.js): id bzw. path setzen; goto("id n") greift nicht.
function at(api, id) { api.id = id; return api; }
function idsOf(list) { // ["id", 3, "id", 7] -> [3, 7]
  var out = [];
  for (var i = 0; i < list.length; i++) if (list[i] === "id") out.push(Number(list[i + 1]));
  return out;
}
function str(api, prop) { return String(api.getstring(prop)).replace(/^"(.*)"$/, "$1"); }
function num(api, prop) { return Number(api.get(prop)); }
function info(text) { outlet(0, "info", text); }
function deviceIds() { return idsOf(parent.get("devices")); }

// Bereich rechts von Sirens: alle direkt folgenden Geräte desselben Effekt-Typs.
function region() {
  parent.path = "this_device canonical_parent"; // falls Sirens auf eine andere Spur gezogen wurde
  var ids = deviceIds();
  var start = ids.indexOf(Number(me.id));
  if (start < 0) return null;
  var items = [];
  for (var i = start + 1; i < ids.length; i++) {
    at(cur, ids[i]);
    if (num(cur, "type") !== EFFECT_TYPE) break; // z. B. Instrument hinter Sirens MIDI
    items.push({ id: ids[i], info: parseName(str(cur, "name")) });
  }
  return { start: start + 1, items: items };
}

function randomizeParams(pids) {
  pids.forEach(function (pid) {
    at(pcur, pid);
    var q = { name: str(pcur, "name"), state: num(pcur, "state"), isEnabled: num(pcur, "is_enabled") === 1 };
    if (!shouldRandomize(q)) return;
    q.min = num(pcur, "min"); q.max = num(pcur, "max"); q.quantized = num(pcur, "is_quantized") === 1;
    q.value = num(pcur, "value");
    // default_value nur dort lesen, wo randomValue es braucht (Schutz der Stufen 1–2 für laute/leise Regler)
    if (settings.stage < 3 && !q.quantized && RISKY_RE.test(q.name)) q.defaultValue = num(pcur, "default_value");
    pcur.set("value", randomValue(q, settings.strength, settings.stage, Math.random));
  });
}

// Alles, was Live verändert, läuft in kleinen Schritten über jobTask, damit Live bedienbar bleibt:
// je ein Gerät einfügen/verschieben bzw. je 8 Parameter würfeln pro Schritt.
function queueRandomize(ids) {
  ids.forEach(function (id) {
    jobs.push(function () {
      var pids = idsOf(at(cur, id).get("parameters"));
      for (var i = 0; i < pids.length; i += 8) jobs.push(randomizeParams.bind(null, pids.slice(i, i + 8)));
    });
  });
  jobTask.schedule(0);
}
function runJob() {
  var job = jobs.shift();
  try { if (job) job(); } catch (e) { jobs = []; busy = false; info("Fehler: " + e.message); }
  if (jobs.length) return jobTask.schedule(5);
  cur.id = 0; pcur.id = 0; // nichts mehr verfolgen, sonst meldet Live jede Kettenänderung an diese Objekte
}

function insertAt(entry, index) {
  var before = deviceIds().length;
  try { parent.call("insert_device", entry.insert, index); } catch (e) { /* unten geprüft */ }
  var ids = deviceIds();
  if (ids.length === before) { info(entry.insert + " ließ sich nicht einfügen"); return 0; }
  at(cur, ids[index]).set("name", formatName({ base: str(cur, "name"), managed: true, limiter: !!entry.limiter, lock: "" }));
  return ids[index];
}

// ---------- Würfeln ----------
function doRoll() {
  if (tooOld) return info("Kette würfeln braucht Live 12.3 oder neuer");
  if (busy) return; // eine Kette baut sich noch auf
  var r = region();
  if (!r) return;
  busy = true;
  jobs = [];
  var n = randInt(1, settings.maxlen, Math.random);
  var names = pickEffects(poolFor(POOL, settings.stage), n, Math.min(settings.maxrep, settings.maxlen), Math.random);
  var plan = planLayout(r.items, names, settings.scope, KIND === "audio" && settings.stage < 3);
  var pos = r.start, fresh = [];
  jobs.push(function () {
    for (var i = r.items.length - 1; i >= 0; i--) // von rechts löschen, damit Indizes stimmen
      if (plan.remove.indexOf(r.items[i].id) >= 0) parent.call("delete_device", r.start + i);
  });
  plan.order.forEach(function (entry) {
    jobs.push(function () {
      if (entry.insert) {
        var id = insertAt(entry, pos);
        if (!id) return;
        if (!entry.limiter) fresh.push(id);
        pos++;
        return;
      }
      // Fixierte Geräte rücken nur nach links (alles davor ist schon fertig).
      if (deviceIds().indexOf(entry.id) !== pos) song.call("move_device", "id", entry.id, "id", Number(parent.id), pos);
      pos++;
    });
  });
  jobs.push(function () {
    busy = false;
    info(names.length + " Effekte gewürfelt");
    refresh();
    queueRandomize(fresh);
  });
  jobTask.schedule(0);
}

function doRollParams() {
  if (busy) return;
  var r = region();
  if (!r) return;
  var ids = r.items.filter(function (it) { return !it.info.limiter && isRemovable(it.info, settings.scope); })
    .map(function (it) { return it.id; });
  info(ids.length ? "Parameter von " + ids.length + " Geräten neu"
    : "Keine Sirens-Geräte rechts: erst Kette würfeln oder Bereich „Alle rechts“");
  jobs = []; // altes Parameter-Würfeln abbrechen, statt Schritte aufzustauen
  queueRandomize(ids);
}

// Änderungen am Set nie direkt aus einer Live-Benachrichtigung heraus: über Task entkoppeln.
function roll() { if (ready) rollTask.schedule(0); }
function rollparams() { if (ready) paramTask.schedule(0); }

// ---------- Kette anzeigen, Gerät wählen, fixieren ----------
function refresh() {
  if (!ready || busy) return;
  var r = region();
  if (!r) return;
  chainIds = r.items.map(function (it) { return it.id; });
  outlet(0, ["chain"].concat(r.items.length ? r.items.map(function (it, i) { return chainLabel(it.info, i); }) : ["(leer)"]));
  if (chainIds.indexOf(selectedId) < 0) selectedId = chainIds.length ? chainIds[0] : 0;
  if (chainIds.length) outlet(0, "chainsel", chainIds.indexOf(selectedId));
  sendLockState();
}

function sendLockState() {
  if (!selectedId) return outlet(0, "lockstate", 0);
  outlet(0, "lockstate", Math.max(0, LOCKS.indexOf(parseName(str(at(cur, selectedId), "name")).lock)));
}

function select(i) { selectedId = chainIds[i] || 0; if (ready) sendLockState(); }

function lock(k) {
  if (!ready || !selectedId) return;
  var parsed = parseName(str(at(cur, selectedId), "name"));
  parsed.lock = LOCKS[k] || "";
  cur.set("name", formatName(parsed));
  refresh();
}

// ---------- Einstellungen aus der Oberfläche ----------
function maxlen(v) { settings.maxlen = Math.max(1, Math.round(v)); }
function maxrep(v) { settings.maxrep = Math.max(1, Math.round(v)); }
function strength(v) { settings.strength = Math.max(0, Math.min(1, v / 100)); }
var STAGE_ICONS = ["panda", "moodeng", "mandrake"]; // wie ICONS in tools/build.js
function stage(v) { // Schalter liefert 0..2; die gewählte Stufe zeigt ihr „threat“-Bild, die anderen „calm“
  var s = Math.round(v) + 1, changed = s !== settings.stage;
  settings.stage = s;
  outlet(0, ["stagepics"].concat(STAGE_ICONS.map(function (n, i) {
    return n + (i === s - 1 ? "_threat.png" : "_calm.png");
  })));
  if (changed && settled) rollparams(); // neue Stufe gleich hörbar; nicht beim Laden des Sets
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
  if (settings.auto && settings.unit === 0) { timeObserver.path = "live_set"; timeObserver.property = "current_song_time"; }
  else timeObserver.id = 0; // sonst ruft Live während der Wiedergabe ständig onSongTime auf
  if (settings.auto && settings.unit === 1) {
    timerTask.interval = settings.interval * 1000;
    timerTask.repeat(-1, timerTask.interval); // erst nach einem Intervall, nicht sofort
  }
}

function onSongTime(args) {
  if (!settings.auto || settings.unit !== 0 || args[0] !== "current_song_time") return;
  var barBeats = num(song, "signature_numerator") * 4 / num(song, "signature_denominator");
  var block = Math.floor(Number(args[1]) / (barBeats * settings.interval));
  if (lastBlock !== null && block !== lastBlock) roll();
  lastBlock = block;
}

// ---------- Start ----------
function init() { // kommt von live.thisdevice, erst dann ist die Live-API nutzbar
  if (ready) return;
  me = new LiveAPI("this_device");
  parent = new LiveAPI("this_device canonical_parent");
  song = new LiveAPI("live_set");
  cur = new LiveAPI("this_device");
  pcur = new LiveAPI("this_device");
  rollTask = new Task(doRoll);
  paramTask = new Task(doRollParams);
  refreshTask = new Task(refresh);
  timerTask = new Task(doRoll);
  jobTask = new Task(runJob);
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
  // Beim Laden senden alle Regler ihren Wert erneut; erst danach würfelt ein Stufenwechsel.
  new Task(function () { settled = true; }).schedule(200);
  if (tooOld) info("Braucht Live 12.3 oder neuer (läuft: " + major + "." + minor + ")");
}
