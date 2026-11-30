// ALLTAG-WIDGETS · Scriptable
// Diese Datei lädt das Loader-Skript in Scriptable von GitHub und führt sie aus (BASIS = Adresse des Code-Repos).
// Daten: privates Daten-Repo über die GitHub-API, das Token liegt im Schlüsselbund von Scriptable.
// Logik für Aufgaben und Budget: dieselben Module wie die App (shared/util.js, tasks.js, finance.js),
// damit Widget und App immer gleich rechnen.
//
// Widget-Parameter (in Scriptable beim Widget eintragen): aufgaben, budget, einkauf, woche, abfahrt, übersicht.
// Zusätze: „aufgaben studium“, „aufgaben leben“, „abfahrt campus“, „abfahrt zuhause“, „abfahrt bus“,
// „abfahrt Marienplatz“ (beliebige Haltestelle). Ohne Parameter: übersicht.

const VERSION = '1.0';
const STD_REPO = 'xtobi06-code/data-np';
const MVG = 'https://www.mvg.de/api/bgw-pt/v3';
// Bekannte Orte für die Abfahrten. Die nähere Haltestelle gilt bis NAH_M Meter, sonst die nächste in der Nähe.
const ORTE = [
  { key: 'zuhause', name: 'Zuhause', suche: 'Garching' },
  { key: 'campus', name: 'Campus', suche: 'Garching-Forschungszentrum' },
];
const NAH_M = 2500;

/* ---------- Farben, Schrift, Bausteine ---------- */
const HEX = { bg1: '#1C2130', bg2: '#0F1219', rot: '#FF453A', orange: '#FF9F0A', gruen: '#30D158', blau: '#0A84FF', tuerkis: '#64D2FF' };
const col = (hex, a = 1) => new Color(hex, a);
const W = col('#FFFFFF');
const W2 = col('#FFFFFF', 0.64);
const W3 = col('#FFFFFF', 0.42);
const STATUS_FARBE = { ok: HEX.gruen, warn: HEX.orange, bad: HEX.rot, neutral: '#8E8E93' };
const LINIE = { U1: '#3C7233', U2: '#C4022E', U3: '#ED6720', U4: '#00A984', U5: '#BC7A00', U6: '#0065AE', U7: '#3C7233', U8: '#C4022E', S1: '#16BAE7', S2: '#76B82A', S3: '#951B81', S4: '#E30613', S6: '#00975F', S7: '#943126', S8: '#333333', S20: '#F05A73' };
const ART_FARBE = { UBAHN: '#0065AE', SBAHN: '#408335', TRAM: '#D82020', BUS: '#00586A', REGIONAL_BUS: '#00586A', BAHN: '#555555' };

const SCHRIFT = { r: 'systemFont', m: 'mediumSystemFont', s: 'semiboldSystemFont', b: 'boldSystemFont', z: 'mediumMonospacedSystemFont', zs: 'semiboldMonospacedSystemFont' };
function schrift(g, art = 'r') {
  const n = SCHRIFT[art] || 'systemFont';
  try { if (typeof Font[n] === 'function') return Font[n](g); } catch (e) { /* ältere Version */ }
  return art === 'r' ? Font.systemFont(g) : Font.boldSystemFont(g);
}
function text(st, s, g = 13, art = 'r', farbe = W, opt = {}) {
  const t = st.addText(String(s));
  t.font = schrift(g, art);
  t.textColor = farbe;
  t.lineLimit = opt.zeilen || 1;
  if (opt.min) t.minimumScaleFactor = opt.min;
  if (opt.mitte) t.centerAlignText();
  if (opt.rechts) t.rightAlignText();
  return t;
}
// Text links in einer Spalte. Ohne die Reihe mit Abstandhalter würde iOS ihn mittig setzen.
function zeileText(st, s, g = 13, art = 'r', farbe = W, opt = {}) { const r = reihe(st); const t = text(r, s, g, art, farbe, opt); r.addSpacer(); return t; }
function reihe(st, abstand = 0) { const s = st.addStack(); s.layoutHorizontally(); s.centerAlignContent(); s.spacing = abstand; return s; }
function spalte(st, abstand = 0) { const s = st.addStack(); s.layoutVertically(); s.spacing = abstand; return s; }
function symbol(st, name, g, farbe) {
  const sf = SFSymbol.named(name);
  if (!sf) return null;
  sf.applyFont(schrift(g, 's'));
  const i = st.addImage(sf.image);
  i.imageSize = new Size(g * 1.2, g * 1.2);
  i.tintColor = farbe;
  return i;
}
function bild(st, img, w, h) { const i = st.addImage(img); i.imageSize = new Size(w, h); return i; }
function mittig(st, fn) { const r = reihe(st); r.addSpacer(); fn(r); r.addSpacer(); return r; }

/* ---------- Zeichnen (Ringe, Balken) ---------- */
function leinwand(w, h) {
  const dc = new DrawContext();
  dc.size = new Size(w, h);
  dc.opaque = false;
  dc.respectScreenScale = true;
  return dc;
}
function rundeFlaeche(dc, x, y, w, h, r, farbe) {
  const p = new Path();
  p.addRoundedRect(new Rect(x, y, w, h), r, r);
  dc.addPath(p);
  dc.setFillColor(farbe);
  dc.fillPath();
}
// Ring mit runden Enden. Ein Bogen wird aus vielen kurzen Linien gesetzt, die Enden sind kleine Kreise.
function ringBild(d, lw, anteil, farbe, spur = col('#FFFFFF', 0.14)) {
  const dc = leinwand(d, d);
  const r = (d - lw) / 2;
  const box = new Rect(lw / 2, lw / 2, d - lw, d - lw);
  dc.setLineWidth(lw);
  dc.setStrokeColor(spur);
  dc.strokeEllipse(box);
  const f = Math.max(0, Math.min(1, anteil || 0));
  if (f >= 0.999) {
    dc.setStrokeColor(farbe);
    dc.strokeEllipse(box);
  } else if (f > 0.004) {
    const pt = (t) => { const a = t * 2 * Math.PI - Math.PI / 2; return new Point(d / 2 + r * Math.cos(a), d / 2 + r * Math.sin(a)); };
    const n = Math.max(3, Math.ceil(f * 140));
    const p = new Path();
    p.move(pt(0));
    for (let i = 1; i <= n; i++) p.addLine(pt((f * i) / n));
    dc.addPath(p);
    dc.setStrokeColor(farbe);
    dc.strokePath();
    dc.setFillColor(farbe);
    for (const t of [0, f]) { const q = pt(t); dc.fillEllipse(new Rect(q.x - lw / 2, q.y - lw / 2, lw, lw)); }
  }
  return dc.getImage();
}
// Gestapelter Balken. teile: [{ wert, farbe }], max: Skalenende. marke (0..1): heller Strich für „heute“.
function balkenBild(w, h, teile, max, marke = null) {
  const ue = marke != null ? 2.5 : 0;
  const dc = leinwand(w, h + 2 * ue);
  rundeFlaeche(dc, 0, ue, w, h, h / 2, col('#FFFFFF', 0.12));
  let x = 0;
  for (const t of teile) {
    const bw = max > 0 ? (t.wert / max) * w : 0;
    if (bw < 0.4 || x >= w - 0.5) continue;
    const br = Math.max(1.6, Math.min(bw, w - x) - 1.6);
    rundeFlaeche(dc, x, ue, br, h, Math.min(h / 2, br / 2), col(t.farbe));
    x += bw;
  }
  if (marke != null && marke > 0.01 && marke < 0.99) {
    dc.setFillColor(col('#FFFFFF', 0.92));
    dc.fillRect(new Rect(marke * w - 0.75, 0, 1.5, h + 2 * ue));
  }
  return dc.getImage();
}
// Fortschritt je Modul: Abschnitte nach Anzahl, gefüllt nach erledigt.
function segmentBild(w, h, segs) {
  const dc = leinwand(w, h);
  const summe = segs.reduce((s, x) => s + x.g, 0) || 1;
  let x = 0;
  for (const s of segs) {
    const bw = (s.g / summe) * w;
    const br = Math.max(2, bw - 2);
    rundeFlaeche(dc, x, 0, br, h, Math.min(h / 2, br / 2), col(s.farbe, 0.26));
    if (s.f > 0) {
      const fw = Math.max(Math.min(h, br), br * (s.f / s.g));
      rundeFlaeche(dc, x, 0, fw, h, Math.min(h / 2, fw / 2), col(s.farbe));
    }
    x += bw;
  }
  return dc.getImage();
}
function punktBild(d, farbe) {
  const dc = leinwand(d, d);
  dc.setFillColor(col(farbe));
  dc.fillEllipse(new Rect(0, 0, d, d));
  return dc.getImage();
}

/* ---------- Größen ---------- */
// Widget-Maße in Punkt je Bildschirm (Breite, Höhe): klein, mittel-Breite, groß-Höhe.
const MASSE = [[440, 170, 364, 382], [430, 170, 364, 382], [428, 170, 364, 382], [414, 169, 360, 379], [402, 162, 348, 366], [393, 158, 338, 354], [390, 158, 338, 354], [375, 155, 329, 345], [360, 155, 329, 345], [320, 141, 292, 311]];
function masse(fam) {
  let b = 390;
  try { const s = Device.screenSize(); b = Math.min(s.width, s.height); } catch (e) { /* Standard */ }
  const m = MASSE.find((x) => x[0] <= b + 0.5) || MASSE[MASSE.length - 1];
  if (fam === 'small') return { w: m[1], h: m[1] };
  if (fam === 'medium') return { w: m[2], h: m[1] };
  return { w: m[2], h: m[3] };
}
const PAD = 14;
const innen = (fam) => masse(fam).w - 2 * PAD;
const ZUBEHOER = ['accessoryCircular', 'accessoryRectangular', 'accessoryInline'];

/* ---------- Speicher und Netz ---------- */
const KC_TOKEN = 'alltag-token';
const KC_REPO = 'alltag-repo';
const holeToken = () => (Keychain.contains(KC_TOKEN) ? Keychain.get(KC_TOKEN) : '');
const holeRepo = () => (Keychain.contains(KC_REPO) ? Keychain.get(KC_REPO) : STD_REPO);
const fm = FileManager.local();
const ORDNER = fm.joinPath(fm.libraryDirectory(), 'alltag-cache');
if (!fm.fileExists(ORDNER)) fm.createDirectory(ORDNER, true);
const cpfad = (n) => fm.joinPath(ORDNER, n.replace(/[^\w.-]+/g, '_'));
function cacheLesen(n) {
  const p = cpfad(n);
  if (!fm.fileExists(p)) return null;
  try { return { wert: JSON.parse(fm.readString(p)), zeit: fm.modificationDate(p) }; } catch (e) { return null; }
}
function cacheSchreiben(n, wert) { try { fm.writeString(cpfad(n), JSON.stringify(wert)); } catch (e) { /* egal */ } }
function cacheLeeren() { for (const f of fm.listContents(ORDNER)) fm.remove(fm.joinPath(ORDNER, f)); }

class FehlerToken extends Error {}

async function ghDatei(name) {
  const r = new Request(`https://api.github.com/repos/${holeRepo()}/contents/${name}`);
  r.headers = { Authorization: `Bearer ${holeToken()}`, Accept: 'application/vnd.github.raw+json', 'X-GitHub-Api-Version': '2022-11-28' };
  r.timeoutInterval = 12;
  const t = await r.loadString();
  const s = r.response && r.response.statusCode;
  if (s === 401) throw new FehlerToken('Token ungültig oder abgelaufen.');
  if (s === 404) throw new FehlerToken('Kein Zugriff auf das Daten-Repo.');
  if (s !== 200) throw new Error(`GitHub antwortet mit ${s}.`);
  return JSON.parse(t);
}
// Lädt Dateien aus dem Daten-Repo. Ohne Netz kommt der letzte Stand, offline = Zeit dieses Stands.
async function ladeDaten(namen) {
  if (!holeToken()) throw new FehlerToken('Noch nicht verbunden.');
  const D = {};
  let offline = null;
  await Promise.all(namen.map(async (n) => {
    try {
      D[n] = await ghDatei(n);
      cacheSchreiben('d-' + n, D[n]);
    } catch (e) {
      if (e instanceof FehlerToken) throw e;
      const c = cacheLesen('d-' + n);
      if (!c) throw e;
      D[n] = c.wert;
      if (!offline || c.zeit < offline) offline = c.zeit;
    }
  }));
  return { D, offline };
}

// Code-Dateien der App (shared/*.js) laden, höchstens alle maxMin Minuten neu.
async function codeText(pfad, maxMin) {
  const p = cpfad('c-' + pfad);
  const alt = fm.fileExists(p) ? (Date.now() - fm.modificationDate(p).getTime()) / 60000 : Infinity;
  if (config.runsInApp || alt > maxMin) {
    try {
      const r = new Request(BASIS + pfad + '?t=' + Math.floor(Date.now() / 60000));
      r.timeoutInterval = 10;
      const t = await r.loadString();
      if (r.response.statusCode === 200 && t.length > 20) { fm.writeString(p, t); return t; }
    } catch (e) { /* Zwischenspeicher */ }
  }
  if (fm.fileExists(p)) return fm.readString(p);
  throw new Error('Keine Verbindung zu GitHub.');
}
// Wandelt die ES-Module der App in Funktionen um (import/export einfacher Form).
async function ladeModule() {
  const namen = ['util', 'tasks', 'finance'];
  const q = {};
  await Promise.all(namen.map(async (n) => { q[n] = await codeText(`shared/${n}.js`, 30); }));
  const fertig = {};
  const lade = (n) => {
    if (fertig[n]) return fertig[n];
    if (q[n] == null) throw new Error(`Modul ${n} fehlt.`);
    const exp = (fertig[n] = {});
    const namenExp = [];
    let src = q[n].replace(/^\s*import\s*\{([\s\S]*?)\}\s*from\s*['"]\.\/([\w-]+)\.js['"]\s*;?/gm, (_, liste, dep) => {
      const b = liste.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
        const [a, alias] = x.split(/\s+as\s+/);
        return `${(alias || a).trim()} = __imp('${dep}')['${a.trim()}']`;
      });
      return b.length ? `const ${b.join(', ')};` : '';
    });
    if (/^\s*(import\s|export\s+default|export\s*\{)/m.test(src)) throw new Error(`Modul ${n}: Import/Export-Form wird nicht unterstützt.`);
    src = src.replace(/^export\s+((?:async\s+)?function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm, (_, art, name) => { namenExp.push(name); return `${art} ${name}`; });
    src = `'use strict';\n${src}\n${namenExp.map((x) => `__exp['${x}'] = ${x};`).join('\n')}`;
    new Function('__imp', '__exp', src)(lade, exp);
    return exp;
  };
  return { U: lade('util'), T: lade('tasks'), F: lade('finance') };
}

/* ---------- Aufgaben ---------- */
function aufgabenModell(M, D, jetzt, liste) {
  const { U, T } = M;
  const e = D['einstellungen.json'] || {};
  const regeln = (D['regeln.json'] && D['regeln.json'].regeln) || [];
  T.setzeModule(e.module);
  const vorhanden = (D['aufgaben.json'] && D['aufgaben.json'].aufgaben) || [];
  // Die App legt Aufgaben aus den Regeln erst beim Öffnen an. Das Widget denkt sie voraus.
  const alle = [...vorhanden, ...T.erzeugen(e, regeln, vorhanden, jetzt)];
  const mD = U.addDays(jetzt, 1);
  const hS = U.isoDate(jetzt);
  const kommend = T.erzeugen(e, regeln, alle, mD).map((a) => ({ ...a, status: 'offen' }));
  const passt = (a) => a.status === 'offen' && (!liste || a.liste === liste);
  const amTag = (a, d) => T.istHeute(a, d) && (a.faellig || a.regel);
  const offen = alle.filter(passt);
  const regel = Object.fromEntries(regeln.map((r) => [r.id, r]));
  const zeit = (a) => {
    const r = a.regel && regel[a.regel];
    return r && r.zeiten && a.datum ? r.zeiten[String(U.isoDow(U.parseDate(a.datum)))] || '' : '';
  };
  // Eigene Fristen zuerst, danach die Vorlesungen nach Uhrzeit.
  const nachZeit = (x, y) => (!!y.faellig - !!x.faellig) || (zeit(x) || '99').localeCompare(zeit(y) || '99') || (x.modul || '~').localeCompare(y.modul || '~') || x.titel.localeCompare(y.titel);
  // Nachholen: was diese Woche liegen blieb, der Reihe nach (Montag vor Mittwoch).
  // Alles von früher steht dahinter, das Neueste davon zuerst, damit Uraltes ganz unten landet.
  const sonntag = (kw) => { const [y, n] = kw.split('-W').map(Number); return U.isoDate(U.addDays(U.montag(new Date(y, 0, 4)), (n - 1) * 7 + 6)); };
  const tagVon = (a) => a.faellig || (T.kwVon(a) ? sonntag(T.kwVon(a)) : a.datum) || a.ab || (a.erstellt || '').slice(0, 10);
  const grenze = U.isoDate(U.montag(jetzt));
  const dieseWoche = (a) => tagVon(a) >= grenze;
  const nachholen = offen.filter((a) => T.ueberfaellig(a, jetzt))
    .sort((x, y) => (dieseWoche(y) - dieseWoche(x)) || (dieseWoche(x) ? tagVon(x).localeCompare(tagVon(y)) : tagVon(y).localeCompare(tagVon(x))) || (x.modul || '~').localeCompare(y.modul || '~'));
  const heute = offen.filter((a) => !nachholen.includes(a) && amTag(a, jetzt)).sort(nachZeit);
  const morgen = [...offen, ...kommend.filter(passt)].filter((a) => !heute.includes(a) && !nachholen.includes(a) && amTag(a, mD)).sort(nachZeit);
  const kw = U.kwKey(jetzt);
  const bis = U.isoDate(U.addDays(jetzt, 6));
  const abends = jetzt.getHours() >= 18;
  // Morgen ist abends ein eigener Abschnitt (oder wenn heute nichts ansteht). Sonst stehen Aufgaben, die morgen fällig sind, unter der Woche.
  const morgenEigen = abends || !heute.length;
  const woche = offen.filter((a) => !heute.includes(a) && !nachholen.includes(a) && !(morgenEigen && morgen.some((m) => m.id === a.id))
    && ((T.kwVon(a) && T.kwVon(a) === kw) || (a.faellig && a.faellig > hS && a.faellig <= bis)))
    .sort((x, y) => (x.faellig || '9').localeCompare(y.faellig || '9') || (x.modul || '~').localeCompare(y.modul || '~'));
  const heuteAlle = alle.filter((a) => a.status !== 'geloescht' && (!liste || a.liste === liste) && amTag(a, jetzt) && !(a.status === 'offen' && nachholen.includes(a)));

  const tagKurz = (s) => {
    const d = U.parseDate(s);
    const tage = Math.round((U.parseDate(hS) - d) / 864e5);
    return tage <= 6 && tage >= -6 ? U.WT[d.getDay()] : `${d.getDate()}.${d.getMonth() + 1}.`;
  };
  const metaWoche = (a) => (a.faellig ? tagKurz(a.faellig) : 'bis So');
  const metaNach = (a) => (a.faellig ? tagKurz(a.faellig) : T.kwVon(a) ? `KW ${Number(T.kwVon(a).slice(-2))}` : a.datum ? tagKurz(a.datum) : '');
  const S = {
    heute: { key: 'heute', titel: 'Heute', items: heute, meta: zeit },
    morgen: { key: 'morgen', titel: 'Morgen', items: morgen, meta: zeit },
    woche: { key: 'woche', titel: 'Diese Woche', items: woche, meta: metaWoche },
    nachholen: { key: 'nachholen', titel: 'Nachholen', items: nachholen, meta: metaNach },
  };
  // Reihenfolge: Heute zuerst. Abends kommt Morgen dazu. Nachholen steht unter der Woche
  // und nur am Wochenende (Zeit zum Nachholen) weiter oben. Nichts davon ist rot.
  const we = jetzt.getDay() === 0 || jetzt.getDay() === 6;
  const r = [];
  if (heute.length) r.push(S.heute);
  if (we && nachholen.length) r.push(S.nachholen);
  if (abends && morgen.length) r.push(S.morgen);
  if (woche.length) r.push(S.woche);
  if (!abends && !heute.length && morgen.length) r.push(S.morgen);
  if (!we && nachholen.length) r.push(S.nachholen);
  return { S, reihenfolge: r, heute, morgen, woche, nachholen, heuteAlle, we, abends };
}
// Breite eines Modulkürzels (SF Pro Semibold, Großbuchstaben), damit es nie abgeschnitten wird.
const ZEICHEN = { A: 0.66, B: 0.64, C: 0.67, D: 0.7, E: 0.57, F: 0.55, G: 0.7, H: 0.71, I: 0.27, J: 0.48, K: 0.64, L: 0.53, M: 0.84, N: 0.72, O: 0.73, P: 0.61, Q: 0.73, R: 0.63, S: 0.59, T: 0.58, U: 0.7, V: 0.64, W: 0.93, X: 0.63, Y: 0.61, Z: 0.6 };
const kuerzelBreite = (m, g) => Math.ceil([...m].reduce((s, c) => s + (ZEICHEN[c.toUpperCase()] || 0.62), 0) * g * 1.08) + 1;
const titelTeile = (a) => (a.modul ? [a.modul, a.titel.startsWith(a.modul) ? a.titel.slice(a.modul.length).trim() : a.titel] : [null, a.titel]);
const kurzTitel = (a) => titelTeile(a).filter(Boolean).join(' ');

function zeileAufgabe(st, a, meta, M, g = 13) {
  const r = reihe(st, 6);
  symbol(r, 'circle', g - 3.5, col(M.T.farbeVon(a)));
  const [m, rest] = titelTeile(a);
  const t = reihe(r, 3);
  if (m) {
    const c = t.addStack();
    c.size = new Size(kuerzelBreite(m, g), 0);
    text(c, m, g, 's', col(M.T.modulFarbe(m)), { min: 0.8 });
    c.addSpacer();
  }
  if (rest) text(t, rest, g, 'r', W);
  r.addSpacer();
  if (meta) {
    // Feste Breite, damit ein langer Titel die Zeit nicht abschneidet.
    const c = r.addStack();
    c.size = new Size(g * 2.9, 0);
    c.addSpacer();
    text(c, meta, g - 1.5, 'r', W3);
  }
  return r;
}
function etikett(st, s, rechts = null, farbe = W3) {
  const r = reihe(st, 4);
  text(r, s.toUpperCase(), 10.5, 's', farbe);
  r.addSpacer();
  if (rechts != null) text(r, rechts, 10.5, 's', W3);
  return r;
}
function fussNachholen(st, liste, g = 11.5) {
  const r = reihe(st, 4);
  symbol(r, 'arrow.uturn.backward', g - 2.5, W3);
  text(r, `${liste.length} nachholen · ${liste.slice(0, 4).map(kurzTitel).join(', ')}`, g, 'r', W3);
  r.addSpacer();
  return r;
}
function datumKurz(U, d) { return `${U.WT[d.getDay()]} ${d.getDate()}. ${U.MON[d.getMonth()]}`; }
function leer(st, symbolName, farbe, titel, unter) {
  st.addSpacer();
  mittig(st, (r) => symbol(r, symbolName, 22, col(farbe)));
  st.addSpacer(6);
  mittig(st, (r) => text(r, titel, 13, 's', W, { mitte: true }));
  if (unter) { st.addSpacer(2); mittig(st, (r) => text(r, unter, 11.5, 'r', W3, { mitte: true, zeilen: 2 })); }
  st.addSpacer();
}

// Füllt eine Spalte mit Abschnitten, bis die Zeilen aufgebraucht sind. Der erste Abschnitt hat keine Überschrift.
// Füllt eine Spalte mit Abschnitten. fair: jeder Abschnitt bekommt zuerst bis zu zwei Zeilen,
// sonst geht der Platz der Reihe nach (der erste Abschnitt zuerst).
function fuelleAbschnitte(st, abschnitte, zeilen, M, g, ersteMitTitel = false, fair = false) {
  const kopf = (i) => (i > 0 || ersteMitTitel ? 1 : 0);
  const plan = [];
  let frei = zeilen;
  for (let i = 0; i < abschnitte.length; i++) {
    if (frei - kopf(i) < 1) break;
    const n = Math.min(abschnitte[i].items.length, fair ? 2 : Infinity, frei - kopf(i));
    plan.push(n);
    frei -= n + kopf(i);
  }
  for (let i = 0; i < plan.length && frei > 0; i++) {
    const mehr = Math.min(abschnitte[i].items.length - plan[i], frei);
    plan[i] += mehr;
    frei -= mehr;
  }
  plan.forEach((n, i) => {
    const s = abschnitte[i];
    if (kopf(i)) {
      if (i > 0) st.addSpacer(5);
      etikett(st, s.titel, String(s.items.length));
      st.addSpacer(2);
    }
    for (const a of s.items.slice(0, n)) { zeileAufgabe(st, a, s.meta(a), M, g); st.addSpacer(3); }
  });
  return abschnitte.slice(0, plan.length);
}

function wAufgaben(w, fam, ctx) {
  const { M, jetzt } = ctx;
  const m = aufgabenModell(M, ctx.D, jetzt, ctx.liste);
  const N = m.S.nachholen;
  const blau = col(HEX.blau);
  const zusatz = ctx.liste === 'studium' ? ' · Studium' : ctx.liste === 'leben' ? ' · Leben' : '';

  if (fam === 'accessoryInline') {
    text(w, m.heute.length ? `${m.heute.length} Aufgaben heute${m.woche.length ? ` · ${m.woche.length} Woche` : ''}` : `Heute erledigt${m.woche.length ? ` · ${m.woche.length} Woche` : ''}`);
    return;
  }
  if (fam === 'accessoryCircular') {
    const ges = m.heuteAlle.length;
    w.backgroundImage = ringBild(72, 6, ges ? (ges - m.heute.length) / ges : 1, W, col('#FFFFFF', 0.25));
    w.addSpacer();
    if (m.heute.length) mittig(w, (r) => text(r, m.heute.length, 22, 'b'));
    else mittig(w, (r) => symbol(r, 'checkmark', 18, W));
    mittig(w, (r) => text(r, 'heute', 10, 's', W2));
    w.addSpacer();
    return;
  }
  if (fam === 'accessoryRectangular') {
    const k = reihe(w, 4);
    symbol(k, 'checklist', 11, W);
    text(k, m.heute.length ? `Heute · ${m.heute.length} offen` : 'Heute erledigt', 13, 's');
    k.addSpacer();
    const liste = m.heute.length ? m.heute : m.woche;
    for (const a of liste.slice(0, 2)) {
      const r = reihe(w, 4);
      text(r, kurzTitel(a), 13, 'r', W);
      r.addSpacer();
      const meta = m.heute.length ? m.S.heute.meta(a) : m.S.woche.meta(a);
      if (meta) text(r, meta, 12, 'r', W2);
    }
    if (!liste.length) zeileText(w, m.nachholen.length ? `${m.nachholen.length} nachholen` : 'Nichts offen', 12, 'r', W2);
    w.addSpacer();
    return;
  }

  const sek = m.reihenfolge;
  // Unter der Woche ist Nachholen nur eine Fußzeile, am Wochenende ein eigener Abschnitt.
  const abschnitte = m.we ? sek : sek.filter((s) => s !== N);
  if (fam === 'small') {
    const erste = abschnitte[0];
    const k = reihe(w, 5);
    symbol(k, 'checklist', 12, blau);
    text(k, erste ? erste.titel : 'Heute', 13, 's', blau);
    k.addSpacer();
    if (erste) text(k, erste.items.length, 13, 's', W2);
    if (!erste) {
      leer(w, 'checkmark.circle.fill', HEX.gruen, 'Alles erledigt', null);
      if (N.items.length) fussNachholen(w, N.items, 11);
      return;
    }
    w.addSpacer(7);
    const fuss = N.items.length && !m.we;
    fuelleAbschnitte(w, abschnitte, fuss ? 4 : 5, M, 12.5, false, abschnitte[0] === N);
    w.addSpacer();
    if (fuss) fussNachholen(w, N.items, 11);
    return;
  }
  if (fam === 'medium') {
    const spalten = abschnitte.slice(0, 2);
    if (!spalten.length) {
      const k = reihe(w, 5);
      symbol(k, 'checklist', 12, blau);
      text(k, `Heute · ${datumKurz(M.U, jetzt)}${zusatz}`, 13, 's', blau);
      k.addSpacer();
      leer(w, 'checkmark.circle.fill', HEX.gruen, 'Alles erledigt', m.morgen.length ? `Morgen: ${m.morgen.slice(0, 3).map(kurzTitel).join(', ')}` : null);
      if (N.items.length) fussNachholen(w, N.items);
      return;
    }
    const oben = reihe(w, 16);
    oben.topAlignContent();
    spalten.forEach((s, i) => {
      const sp = spalte(oben, 0);
      const titel = i === 0 && s.key === 'heute' ? `Heute · ${datumKurz(M.U, jetzt)}` : s.titel;
      const k = reihe(sp, 5);
      if (i === 0) symbol(k, 'checklist', 11, blau);
      text(k, titel + (i === 0 ? zusatz : ''), 12, 's', i === 0 ? blau : W2);
      k.addSpacer();
      text(k, s.items.length, 12, 's', W3);
      sp.addSpacer(5);
      const n = N.items.length && !spalten.includes(N) ? 4 : 5;
      for (const a of s.items.slice(0, n)) { zeileAufgabe(sp, a, s.meta(a), M, 12.5); sp.addSpacer(3); }
    });
    w.addSpacer();
    if (N.items.length && !spalten.includes(N)) fussNachholen(w, N.items);
    return;
  }
  // groß
  const k = reihe(w, 5);
  symbol(k, 'checklist', 13, blau);
  text(k, `Aufgaben${zusatz}`, 14, 's', blau);
  k.addSpacer();
  text(k, datumKurz(M.U, jetzt), 13, 'r', W3);
  w.addSpacer(8);
  if (!sek.length) { leer(w, 'checkmark.circle.fill', HEX.gruen, 'Alles erledigt', null); return; }
  fuelleAbschnitte(w, sek, 16, M, 13, true, true);
  w.addSpacer();
}

/* ---------- Budget ---------- */
function budgetModell(M, D, jetzt) {
  const { U, F } = M;
  const kosten = D['kosten.json'] || { buchungen: [] };
  const kats = (D['kategorien.json'] && D['kategorien.json'].kategorien) || [];
  // Fixkosten bucht die App erst beim Öffnen. Das Widget rechnet sie wie die App schon ab dem Monatsersten ein.
  const alle = { buchungen: [...(kosten.buchungen || []), ...F.dauerFaellig(D['dauerkosten.json'] || { posten: [] }, kosten, jetzt)] };
  const u = F.uebersicht(alle, kats, D['einstellungen.json'] || {}, '1m', jetzt);
  const tage = new Date(jetzt.getFullYear(), jetzt.getMonth() + 1, 0).getDate();
  const mk = F.monatKey(jetzt);
  const letzte = F.aktive(alle).filter((b) => b.quelle !== 'dauer' && b.datum.startsWith(mk)).sort((a, b) => b.datum.localeCompare(a.datum));
  const st = F.status(u.summe, u.budget);
  return {
    ...u, letzte, st, farbe: STATUS_FARBE[st],
    tageRest: tage - jetzt.getDate() + 1,
    tagAnteil: (jetzt.getDate() - 1 + (jetzt.getHours() + jetzt.getMinutes() / 60) / 24) / tage,
    monat: U.MON_LANG[jetzt.getMonth()],
    teile: u.kats.filter((k) => k.summe > 0).map((k) => ({ wert: k.summe, farbe: k.farbe })),
    skala: Math.max(u.budget, u.summe),
  };
}
const eur = (M, n) => M.U.euro0(n);
function betragZeile(st, M, b, g) {
  const r = reihe(st, 5);
  const drueber = b.rest < 0;
  text(r, eur(M, Math.abs(b.rest)), g, 'b', drueber ? col(HEX.rot) : W, { min: 0.7 });
  r.addSpacer();
  return { r, drueber };
}
function katZelle(st, M, k, g = 12) {
  const r = reihe(st, 5);
  bild(r, punktBild(7, k.farbe), 7, 7);
  text(r, k.name, g, 'r', W2);
  r.addSpacer();
  // Betrag ohne €-Zeichen, rot wenn über dem Kategoriebudget. Dahinter grau das Budget.
  // Feste Breite: Bei langen Namen wird der Name gekürzt, nie der Betrag.
  const drueber = k.budget > 0 && k.summe > k.budget;
  const a = String(Math.round(k.summe));
  const bu = k.budget > 0 ? `/${Math.round(k.budget)}` : '';
  const b = reihe(r, 0);
  b.size = new Size(Math.ceil((a.length + bu.length) * g * 0.64) + 2, 0);
  b.addSpacer();
  text(b, a, g, 's', drueber ? col(HEX.rot) : W);
  if (bu) text(b, bu, g - 0.5, 'r', W3);
  return r;
}
function katGitter(st, M, kats, zeilen, g = 12) {
  const z = spalte(st, 4);
  for (let i = 0; i < zeilen; i++) {
    const r = reihe(z, 16);
    for (const k of [kats[i * 2], kats[i * 2 + 1]]) {
      if (k) katZelle(r, M, k, g);
      else r.addSpacer();
    }
  }
}
// Kategorien, die gerade wichtig sind: zuerst über dem Budget, dann nach Ausgaben.
function wichtigeKats(b) {
  return [...b.kats].sort((x, y) => ((y.budget > 0 && y.summe > y.budget) - (x.budget > 0 && x.summe > x.budget)) || y.summe - x.summe || (y.budget || 0) - (x.budget || 0));
}

function wBudget(w, fam, ctx) {
  const { M, jetzt } = ctx;
  const b = budgetModell(M, ctx.D, jetzt);
  const gruen = col(HEX.gruen);
  const proTag = b.rest > 0 && b.restTag != null ? `${eur(M, b.restTag)} pro Tag` : null;

  if (fam === 'accessoryInline') {
    text(w, b.rest >= 0 ? `${eur(M, b.rest)} übrig${proTag ? ` · ${eur(M, b.restTag)}/Tag` : ''}` : `${eur(M, -b.rest)} über Budget`);
    return;
  }
  if (fam === 'accessoryCircular') {
    w.backgroundImage = ringBild(72, 6, b.budget ? b.summe / b.budget : 0, W, col('#FFFFFF', 0.25));
    w.addSpacer();
    mittig(w, (r) => text(r, (b.rest < 0 ? '+' : '') + Math.round(Math.abs(b.rest)), 17, 'b', W, { min: 0.6 }));
    mittig(w, (r) => text(r, b.rest < 0 ? 'drüber' : '€ übrig', 9.5, 's', W2));
    w.addSpacer();
    return;
  }
  if (fam === 'accessoryRectangular') {
    const k = reihe(w, 4);
    symbol(k, 'eurosign.circle', 11, W);
    text(k, `Budget ${b.monat}`, 12, 's', W2);
    k.addSpacer();
    zeileText(w, b.rest >= 0 ? `${eur(M, b.rest)} übrig` : `${eur(M, -b.rest)} drüber`, 17, 'b');
    zeileText(w, b.rest >= 0 ? `${proTag || ''}${proTag ? ' · ' : ''}noch ${b.tageRest} ${b.tageRest === 1 ? 'Tag' : 'Tage'}` : `${eur(M, b.summe)} von ${eur(M, b.budget)}`, 12, 'r', W2);
    w.addSpacer();
    return;
  }

  const kopf = (g) => {
    const k = reihe(w, 5);
    symbol(k, 'eurosign.circle.fill', g - 1, gruen);
    text(k, b.monat, g, 's', gruen);
    if (fam !== 'small') text(k, `· noch ${b.tageRest} ${b.tageRest === 1 ? 'Tag' : 'Tage'}`, g - 1, 'r', W3);
    k.addSpacer();
    return k;
  };
  const bw = innen(fam);
  if (fam === 'small') {
    const k = kopf(13);
    bild(k, ringBild(30, 4.5, b.budget ? b.summe / b.budget : 0, col(b.farbe)), 30, 30);
    w.addSpacer();
    betragZeile(w, M, b, 28);
    zeileText(w, b.rest >= 0 ? (proTag ? `übrig · ${eur(M, b.restTag)}/Tag` : 'übrig') : `drüber · ${eur(M, b.summe)} / ${Math.round(b.budget)}`, 12, 'r', W2);
    w.addSpacer(9);
    bild(w, balkenBild(bw, 6, b.teile, b.skala, b.summe <= b.budget ? b.tagAnteil * b.budget / b.skala : null), bw, b.summe <= b.budget ? 11 : 6);
    return;
  }
  const g = fam === 'medium' ? 12 : 13;
  kopf(13);
  if (fam === 'medium') w.addSpacer();
  else w.addSpacer(8);
  const z = reihe(w, 6);
  text(z, b.rest >= 0 ? eur(M, b.rest) : eur(M, -b.rest), fam === 'medium' ? 24 : 30, 'b', b.rest < 0 ? col(HEX.rot) : W);
  text(z, b.rest >= 0 ? 'übrig' : 'über Budget', 13, 'm', W2);
  z.addSpacer();
  text(z, proTag || `${eur(M, b.summe)} von ${eur(M, b.budget)}`, 12, 'r', W2);
  w.addSpacer(fam === 'medium' ? 6 : 10);
  const mitMarke = b.summe <= b.budget;
  bild(w, balkenBild(bw, 7, b.teile, b.skala, mitMarke ? (b.tagAnteil * b.budget) / b.skala : null), bw, mitMarke ? 12 : 7);
  if (fam === 'medium') {
    w.addSpacer();
    katGitter(w, M, wichtigeKats(b).slice(0, 4), 2, g);
    return;
  }
  w.addSpacer(12);
  katGitter(w, M, b.kats, Math.ceil(b.kats.length / 2), g);
  w.addSpacer(12);
  etikett(w, 'Letzte Ausgaben');
  w.addSpacer(4);
  const farbeVon = Object.fromEntries(b.kats.map((k) => [k.name, k.farbe]));
  for (const x of b.letzte.slice(0, 5)) {
    const r = reihe(w, 6);
    const d = M.U.parseDate(x.datum);
    const dz = r.addStack();
    dz.size = new Size(38, 0);
    text(dz, `${d.getDate()}.${d.getMonth() + 1}.`, 12, 'r', W3);
    dz.addSpacer();
    bild(r, punktBild(7, farbeVon[x.kategorie] || '#8E8E93'), 7, 7);
    text(r, [x.kategorie, x.text].filter(Boolean).join(' · '), 12.5, 'r', W);
    r.addSpacer();
    const bz = r.addStack();
    bz.size = new Size(62, 0);
    bz.addSpacer();
    text(bz, M.U.euro(x.betrag), 12.5, 's', W);
    w.addSpacer(3);
  }
  if (!b.letzte.length) zeileText(w, 'Noch keine Ausgaben in diesem Monat.', 12, 'r', W3);
  w.addSpacer();
}

/* ---------- Einkauf ---------- */
function einkaufModell(D) {
  const a = (D['einkauf.json'] && D['einkauf.json'].artikel) || [];
  return a.filter((x) => x.status === 'offen').sort((x, y) => (x.zeit || '').localeCompare(y.zeit || ''));
}
function artikelZeile(st, a, g = 13) {
  const r = reihe(st, 6);
  symbol(r, 'circle', g - 3.5, col(HEX.orange));
  text(r, a.text, g, 'r', W);
  r.addSpacer();
  return r;
}
function wEinkauf(w, fam, ctx) {
  const liste = einkaufModell(ctx.D);
  const orange = col(HEX.orange);
  if (fam === 'accessoryInline') { text(w, liste.length ? `${liste.length} einkaufen: ${liste.map((a) => a.text).join(', ')}` : 'Einkaufsliste leer'); return; }
  if (fam === 'accessoryCircular') {
    w.addAccessoryWidgetBackground = true;
    w.addSpacer();
    mittig(w, (r) => symbol(r, 'cart', 14, W));
    mittig(w, (r) => text(r, liste.length, 18, 'b'));
    w.addSpacer();
    return;
  }
  if (fam === 'accessoryRectangular') {
    const k = reihe(w, 4);
    symbol(k, 'cart', 11, W);
    text(k, `Einkauf · ${liste.length}`, 13, 's');
    k.addSpacer();
    zeileText(w, liste.length ? liste.map((a) => a.text).join(', ') : 'Nichts auf der Liste', 12.5, 'r', W2, { zeilen: 2 });
    w.addSpacer();
    return;
  }
  const k = reihe(w, 5);
  symbol(k, 'cart.fill', 12, orange);
  text(k, 'Einkauf', 13, 's', orange);
  k.addSpacer();
  text(k, liste.length, 13, 's', W2);
  if (!liste.length) { leer(w, 'checkmark.circle.fill', HEX.gruen, 'Nichts auf der Liste', null); return; }
  w.addSpacer(fam === 'large' ? 9 : 7);
  if (fam === 'small') {
    const n = liste.length > 5 ? 4 : 5;
    for (const a of liste.slice(0, n)) { artikelZeile(w, a, 12.5); w.addSpacer(3); }
    if (liste.length > n) zeileText(w, `+ ${liste.length - n} weitere`, 12, 'r', W3);
    w.addSpacer();
    return;
  }
  const proSpalte = fam === 'medium' ? 5 : 14;
  const max = proSpalte * 2;
  const zeigen = liste.length > max ? liste.slice(0, max - 1) : liste;
  const z = reihe(w, 16);
  z.topAlignContent();
  for (let s = 0; s < 2; s++) {
    const sp = spalte(z, 0);
    const teil = zeigen.slice(s * proSpalte, (s + 1) * proSpalte);
    for (const a of teil) { artikelZeile(sp, a, fam === 'medium' ? 12.5 : 13); sp.addSpacer(fam === 'medium' ? 3 : 4); }
    if (s === 1 && liste.length > max) zeileText(sp, `+ ${liste.length - zeigen.length} weitere`, 12, 'r', W3);
    if (!teil.length) sp.addSpacer();
  }
  w.addSpacer();
}

/* ---------- Studienwoche ---------- */
function wocheModell(M, D, jetzt) {
  const { U, T } = M;
  const e = D['einstellungen.json'] || {};
  const regeln = (D['regeln.json'] && D['regeln.json'].regeln) || [];
  T.setzeModule(e.module);
  const vorhanden = (D['aufgaben.json'] && D['aufgaben.json'].aufgaben) || [];
  const alle = [...vorhanden, ...T.erzeugen(e, regeln, vorhanden, jetzt)];
  const mo = U.montag(jetzt);
  const k = U.kwKey(jetzt);
  const von = U.isoDate(mo);
  const bis = U.isoDate(U.addDays(mo, 6));
  const hS = U.isoDate(jetzt);
  // Wie die Wochenkarte der App: auch die Aufgaben, die in den nächsten Tagen noch entstehen.
  const kommend = T.erzeugen(e, regeln, alle, U.addDays(mo, 6)).map((a) => ({ ...a, status: 'offen' }));
  const auf = [...alle, ...kommend].filter((a) => a.liste === 'studium' && a.regel && a.status !== 'geloescht' && (a.kw ? a.kw === k : a.datum >= von && a.datum <= bis));
  const reihenf = Object.keys(T.module());
  const nach = {};
  for (const a of auf) {
    const x = nach[a.modul] || (nach[a.modul] = { m: a.modul, g: 0, f: 0, farbe: T.modulFarbe(a.modul) });
    x.g++;
    if (a.status === 'erledigt') x.f++;
  }
  const module = Object.values(nach).sort((x, y) => (reihenf.indexOf(x.m) + 99 * (reihenf.indexOf(x.m) < 0)) - (reihenf.indexOf(y.m) + 99 * (reihenf.indexOf(y.m) < 0)));
  const offen = auf.filter((a) => a.status === 'offen' && (a.ab || a.datum || '') <= hS);
  const pause = T.inPause(jetzt, e) || !e.semester || hS < e.semester.von || hS > e.semester.bis;
  return { kw: U.isoWeek(jetzt), g: auf.length, f: auf.filter((a) => a.status === 'erledigt').length, module, offen, pause };
}
function modulZeile(st, M, x, bw, g = 12) {
  const r = reihe(st, 6);
  const c = r.addStack();
  c.size = new Size(32, 0);
  text(c, x.m, g, 's', col(x.farbe));
  c.addSpacer();
  bild(r, segmentBild(bw, 6, [x]), bw, 6);
  r.addSpacer();
  text(r, `${x.f}/${x.g}`, g, 'r', x.f === x.g ? col(HEX.gruen) : W2);
  return r;
}
function wWoche(w, fam, ctx) {
  const { M, jetzt } = ctx;
  const m = wocheModell(M, ctx.D, jetzt);
  const t = col(HEX.tuerkis);
  const fertig = m.g && m.f === m.g;
  if (fam === 'accessoryInline') { text(w, m.g ? `KW ${m.kw}: ${m.f} von ${m.g} erledigt` : `KW ${m.kw}: vorlesungsfrei`); return; }
  if (fam === 'accessoryCircular') {
    w.backgroundImage = ringBild(72, 6, m.g ? m.f / m.g : 0, W, col('#FFFFFF', 0.25));
    w.addSpacer();
    mittig(w, (r) => text(r, m.g ? `${m.f}/${m.g}` : '–', 16, 'b', W, { min: 0.6 }));
    mittig(w, (r) => text(r, `KW ${m.kw}`, 9.5, 's', W2));
    w.addSpacer();
    return;
  }
  if (fam === 'accessoryRectangular') {
    const k = reihe(w, 4);
    symbol(k, 'graduationcap', 11, W);
    text(k, `Studium · KW ${m.kw}`, 13, 's');
    k.addSpacer();
    if (m.g) {
      w.addSpacer(4);
      const r = reihe(w);
      bild(r, segmentBild(150, 6, m.module), 150, 6);
      r.addSpacer();
      w.addSpacer(4);
      zeileText(w, `${m.f} von ${m.g} erledigt`, 12, 'r', W2);
    } else zeileText(w, 'Diese Woche vorlesungsfrei', 12, 'r', W2);
    w.addSpacer();
    return;
  }
  const k = reihe(w, 5);
  symbol(k, 'graduationcap.fill', 12, t);
  text(k, fam === 'small' ? 'Studium' : `Studium · KW ${m.kw}`, 13, 's', t);
  k.addSpacer();
  text(k, fam === 'small' ? `KW ${m.kw}` : m.g ? `${m.f} von ${m.g} erledigt` : '', 12, 'r', W3);
  if (!m.g) { leer(w, 'sun.max.fill', HEX.orange, 'Vorlesungsfrei', 'Diese Woche gibt es keine Termine.'); return; }
  const bw = innen(fam);
  if (fam === 'small') {
    w.addSpacer();
    const z = reihe(w, 4);
    text(z, `${m.f}`, 28, 'b', fertig ? col(HEX.gruen) : W);
    text(z, `/ ${m.g}`, 15, 's', W3);
    z.addSpacer();
    zeileText(w, fertig ? 'alles erledigt' : `erledigt · ${m.g - m.f} offen`, 12, 'r', W2);
    w.addSpacer(9);
    bild(w, segmentBild(bw, 7, m.module), bw, 7);
    return;
  }
  if (fam === 'medium') w.addSpacer();
  else w.addSpacer(10);
  if (fam === 'medium') {
    const halb = (bw - 18) / 2;
    const zeilen = Math.ceil(m.module.length / 2);
    const z = spalte(w, 6);
    for (let i = 0; i < Math.min(zeilen, 3); i++) {
      const r = reihe(z, 18);
      for (const x of [m.module[i * 2], m.module[i * 2 + 1]]) {
        const c = r.addStack();
        c.size = new Size(halb, 0);
        if (x) modulZeile(c, M, x, halb - 32 - 30 - 12);
      }
    }
    w.addSpacer();
    return;
  }
  const z = spalte(w, 6);
  for (const x of m.module) modulZeile(z, M, x, bw - 32 - 40 - 12, 13);
  w.addSpacer(12);
  etikett(w, 'Offen diese Woche', String(m.offen.length));
  w.addSpacer(4);
  const tagKurz = (a) => (a.kw ? 'bis So' : M.U.WT[M.U.parseDate(a.datum).getDay()]);
  for (const a of m.offen.slice(0, 15 - m.module.length - 2)) { zeileAufgabe(w, a, tagKurz(a), M, 13); w.addSpacer(3); }
  if (!m.offen.length) zeileText(w, 'Alles erledigt, was bisher dran war.', 12.5, 'r', W3);
  w.addSpacer();
}

/* ---------- Übersicht ---------- */
function wUebersicht(w, fam, ctx) {
  const { M, jetzt } = ctx;
  const a = aufgabenModell(M, ctx.D, jetzt, null);
  const b = budgetModell(M, ctx.D, jetzt);
  const e = einkaufModell(ctx.D);
  if (ZUBEHOER.includes(fam)) {
    if (fam === 'accessoryInline') { text(w, `${a.heute.length} heute · ${b.rest >= 0 ? eur(M, b.rest) : `+${eur(M, -b.rest)}`} · ${e.length} einkaufen`); return; }
    if (fam === 'accessoryCircular') return wAufgaben(w, fam, ctx);
    const z = (sym, s) => { const r = reihe(w, 5); symbol(r, sym, 11, W); text(r, s, 13, 's'); r.addSpacer(); };
    z('checklist', a.heute.length ? `${a.heute.length} Aufgaben heute` : 'Heute erledigt');
    z('eurosign.circle', b.rest >= 0 ? `${eur(M, b.rest)} übrig` : `${eur(M, -b.rest)} drüber`);
    z('cart', `${e.length} einkaufen`);
    w.addSpacer();
    return;
  }
  if (fam === 'small') {
    zeileText(w, datumKurz(M.U, jetzt), 13, 's', W2);
    w.addSpacer();
    const z = (sym, farbe, wert, rest, wertFarbe = W) => {
      const r = reihe(w, 7);
      const c = r.addStack();
      c.size = new Size(20, 20);
      c.centerAlignContent();
      symbol(c, sym, 14, col(farbe));
      text(r, wert, 17, 'b', wertFarbe, { min: 0.7 });
      text(r, rest, 12, 'r', W2);
      r.addSpacer();
      w.addSpacer(7);
    };
    z('checklist', HEX.blau, a.heute.length || '✓', a.heute.length === 1 ? 'Aufgabe' : a.heute.length ? 'Aufgaben' : 'heute frei');
    z('eurosign.circle.fill', HEX.gruen, eur(M, Math.abs(b.rest)), b.rest >= 0 ? 'übrig' : 'drüber', b.rest < 0 ? col(HEX.rot) : W);
    z('cart.fill', HEX.orange, e.length, 'einkaufen');
    if (a.nachholen.length) zeileText(w, `${a.nachholen.length} nachholen`, 11, 'r', W3);
    return;
  }
  const blau = col(HEX.blau);
  const sek = a.reihenfolge.filter((s) => s !== a.S.nachholen || a.we);
  if (fam === 'medium') {
    const z = reihe(w, 16);
    z.topAlignContent();
    const l = spalte(z, 0);
    const k = reihe(l, 5);
    symbol(k, 'checklist', 11, blau);
    const erste = sek[0];
    text(k, erste && erste.key !== 'heute' ? erste.titel : `Heute · ${datumKurz(M.U, jetzt)}`, 12, 's', blau);
    k.addSpacer();
    l.addSpacer(5);
    if (erste) fuelleAbschnitte(l, sek, a.nachholen.length && !a.we ? 4 : 5, M, 12.5, false, erste === a.S.nachholen);
    else { l.addSpacer(4); zeileText(l, 'Alles erledigt', 12.5, 'r', W2); }
    l.addSpacer();
    if (a.nachholen.length && !a.we) fussNachholen(l, a.nachholen, 11);
    const rb = 122;
    const r = spalte(z, 0);
    r.size = new Size(rb, 0);
    etikett(r, b.monat, null, col(HEX.gruen));
    r.addSpacer(2);
    zeileText(r, b.rest >= 0 ? eur(M, b.rest) : `${eur(M, -b.rest)} drüber`, 19, 'b', b.rest < 0 ? col(HEX.rot) : W, { min: 0.6 });
    zeileText(r, b.rest >= 0 && b.restTag != null ? `übrig · ${eur(M, b.restTag)}/Tag` : `${eur(M, b.summe)} / ${Math.round(b.budget)}`, 11, 'r', W2);
    r.addSpacer(5);
    bild(r, balkenBild(rb, 5, b.teile, b.skala, b.summe <= b.budget ? (b.tagAnteil * b.budget) / b.skala : null), rb, b.summe <= b.budget ? 10 : 5);
    r.addSpacer(9);
    etikett(r, 'Einkauf', String(e.length), col(HEX.orange));
    r.addSpacer(2);
    zeileText(r, e.length ? e.map((x) => x.text).join(', ') : 'Nichts auf der Liste', 11.5, 'r', W2, { zeilen: 2 });
    r.addSpacer();
    return;
  }
  // groß
  const k = reihe(w, 5);
  text(k, datumKurz(M.U, jetzt), 14, 's', W);
  k.addSpacer();
  w.addSpacer(8);
  if (sek.length) fuelleAbschnitte(w, sek, 7, M, 13, true, true);
  else zeileText(w, 'Aufgaben: alles erledigt', 13, 'r', W2);
  if (a.nachholen.length && !a.we) { w.addSpacer(3); fussNachholen(w, a.nachholen); }
  w.addSpacer();
  const bw = innen(fam);
  etikett(w, `Budget ${b.monat}`, null, col(HEX.gruen));
  w.addSpacer(3);
  const z = reihe(w, 6);
  text(z, b.rest >= 0 ? eur(M, b.rest) : eur(M, -b.rest), 20, 'b', b.rest < 0 ? col(HEX.rot) : W);
  text(z, b.rest >= 0 ? 'übrig' : 'über Budget', 12, 'm', W2);
  z.addSpacer();
  if (b.rest > 0 && b.restTag != null) text(z, `${eur(M, b.restTag)} pro Tag`, 12, 'r', W2);
  w.addSpacer(5);
  const mitMarke = b.summe <= b.budget;
  bild(w, balkenBild(bw, 6, b.teile, b.skala, mitMarke ? (b.tagAnteil * b.budget) / b.skala : null), bw, mitMarke ? 11 : 6);
  w.addSpacer(12);
  etikett(w, 'Einkauf', String(e.length), col(HEX.orange));
  w.addSpacer(3);
  zeileText(w, e.length ? e.map((x) => x.text).join(' · ') : 'Nichts auf der Liste', 12.5, 'r', W2, { zeilen: 2 });
}

/* ---------- Abfahrten (MVG) ---------- */
async function mvg(pfad) {
  const r = new Request(MVG + pfad);
  r.timeoutInterval = 10;
  r.headers = { Accept: 'application/json' };
  const j = await r.loadJSON();
  if (r.response.statusCode !== 200) throw new Error(`MVG antwortet mit ${r.response.statusCode}.`);
  return j;
}
const normName = (s) => String(s || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
async function haltestelle(suche) {
  const n = 'h-' + normName(suche);
  const c = cacheLesen(n);
  if (c && c.wert) return c.wert;
  const l = await mvg(`/locations?query=${encodeURIComponent(suche)}&locationTypes=STATION`);
  const st = (Array.isArray(l) ? l : []).filter((x) => x.globalId);
  const ziel = normName(suche);
  const x = st.find((s) => normName(s.name) === ziel) || st.find((s) => normName(`${s.name}${s.place}`).includes(ziel)) || st[0];
  if (!x) return null;
  const h = { id: x.globalId, name: x.name, ort: x.place, lat: x.latitude, lon: x.longitude, arten: x.transportTypes || [] };
  cacheSchreiben(n, h);
  return h;
}
async function naechste(pos) {
  const l = await mvg(`/stations/nearby?latitude=${pos.lat}&longitude=${pos.lon}`);
  const st = (Array.isArray(l) ? l : []).filter((x) => x.globalId);
  const bahn = st.find((x) => (x.transportTypes || []).some((t) => ['UBAHN', 'SBAHN', 'TRAM'].includes(t)));
  const x = bahn || st[0];
  return x ? { id: x.globalId, name: x.name, ort: x.place, lat: x.latitude, lon: x.longitude, arten: x.transportTypes || [] } : null;
}
function distanz(a, b) {
  const R = 6371000;
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
async function standort() {
  const c = cacheLesen('standort');
  let uhrwerk = null;
  try {
    Location.setAccuracyToHundredMeters();
    const frist = new Promise((_, nein) => { uhrwerk = Timer.schedule(6000, false, () => nein(new Error('Zeit'))); });
    const l = await Promise.race([Location.current(), frist]);
    const pos = { lat: l.latitude, lon: l.longitude };
    cacheSchreiben('standort', pos);
    return pos;
  } catch (e) {
    // Ohne frischen Standort: der letzte bekannte, wenn er höchstens 3 Stunden alt ist.
    return c && Date.now() - c.zeit.getTime() < 3 * 3600e3 ? c.wert : null;
  } finally {
    if (uhrwerk) uhrwerk.invalidate();
  }
}
const kurzZiel = (s) => String(s || '').replace(/^Garching,\s*/, '').replace(/^Klinikum\s+/, '').replace(/\s*\(.*?\)\s*$/, '');
const kurzHalt = (s) => { const k = String(s || '').replace(/^Garching,\s*/, ''); return k || s; };

async function abfahrtModell(opts) {
  const frei = opts.filter((o) => !['zuhause', 'campus', 'bus', 'tram', 'alle'].includes(o)).join(' ');
  const wahl = opts.find((o) => o === 'zuhause' || o === 'campus');
  const arten = new Set(['UBAHN']);
  let pos = null;
  let ort = null;
  if (frei) {
    const st = await haltestelle(frei);
    if (!st) throw new Error(`Haltestelle „${frei}“ nicht gefunden.`);
    ort = { key: 'frei', name: st.name, st };
    ['SBAHN', 'TRAM'].forEach((x) => arten.add(x));
  } else {
    const bekannt = [];
    for (const o of ORTE) { try { const st = await haltestelle(o.suche); if (st) bekannt.push({ ...o, st }); } catch (e) { /* weiter */ } }
    if (wahl) ort = bekannt.find((o) => o.key === wahl);
    if (!ort) {
      pos = await standort();
      if (pos) {
        const nah = bekannt.map((o) => ({ ...o, dist: distanz(pos, o.st) })).sort((x, y) => x.dist - y.dist)[0];
        if (nah && nah.dist <= NAH_M) ort = nah;
        else {
          const st = await naechste(pos).catch(() => null);
          if (st) { ort = { key: 'nah', name: st.name, st, dist: distanz(pos, st) }; ['SBAHN', 'TRAM'].forEach((x) => arten.add(x)); }
        }
      }
    }
    // Ohne Standort oder weit weg von jeder Haltestelle (z. B. daheim in Prackenbach): die Haltestelle zu Hause.
    if (!ort) ort = bekannt[0] ? { ...bekannt[0], ohneStandort: !pos, weit: !!pos } : null;
  }
  if (!ort) throw new Error('Keine Haltestelle gefunden.');
  // Reine Bushaltestelle (z. B. irgendwo unterwegs): dann eben Busse.
  if (ort.st.arten.length && !ort.st.arten.some((t) => ['UBAHN', 'SBAHN', 'TRAM'].includes(t))) arten.add('BUS');
  if (opts.includes('bus')) arten.add('BUS');
  if (opts.includes('tram')) arten.add('TRAM');
  if (opts.includes('alle')) ['SBAHN', 'TRAM', 'BUS', 'REGIONAL_BUS'].forEach((x) => arten.add(x));
  const n = 'a-' + ort.st.id + [...arten].join('');
  let roh;
  let offline = null;
  try {
    roh = await mvg(`/departures?globalId=${encodeURIComponent(ort.st.id)}&limit=20&offsetInMinutes=0&transportTypes=${[...arten].join(',')}`);
    cacheSchreiben(n, roh);
  } catch (e) {
    const c = cacheLesen(n);
    if (!c) throw e;
    roh = c.wert;
    offline = c.zeit;
  }
  const jetzt = Date.now();
  const abf = (Array.isArray(roh) ? roh : []).map((d) => ({
    linie: d.label, art: d.transportType, ziel: d.destination, gleis: d.platform,
    zeit: new Date(d.realtimeDepartureTime || d.plannedDepartureTime),
    plan: new Date(d.plannedDepartureTime || d.realtimeDepartureTime),
    spaet: d.delayInMinutes || 0, faellt: !!d.cancelled,
  })).filter((d) => d.zeit.getTime() > jetzt + 20000).sort((x, y) => x.zeit - y.zeit);
  // Gehzeit zur Haltestelle (Luftlinie × 1,3 bei 80 m pro Minute). Züge, die man nicht mehr erreicht, werden blass.
  const fuss = pos && ort.dist > 150 ? Math.ceil((ort.dist * 1.3) / 80) : 0;
  // Richtungen: nach Gleis, wenn es mindestens zwei gibt.
  const gleise = [...new Set(abf.map((d) => d.gleis).filter((g) => g != null))];
  let gruppen = null;
  // Nur an Haltestellen mit einer einzigen Linie (z. B. U6 in Garching). Am Marienplatz teilen sich mehrere Linien ein Gleis.
  if (gleise.length >= 2 && new Set(abf.map((d) => d.linie)).size === 1) {
    gruppen = gleise.map((g) => {
      const l = abf.filter((d) => d.gleis === g);
      const z = {};
      l.forEach((d) => { z[kurzZiel(d.ziel)] = (z[kurzZiel(d.ziel)] || 0) + 1; });
      return { titel: Object.entries(z).sort((x, y) => y[1] - x[1])[0][0], abf: l };
    }).sort((x, y) => x.abf[0].zeit - y.abf[0].zeit).slice(0, 2);
    // Endhaltestelle: beide Gleise fahren in dieselbe Richtung, dann keine Spalten.
    if (gruppen.length < 2 || gruppen[0].titel === gruppen[1].titel) gruppen = null;
  }
  return { ort, abf, gruppen, fuss, offline };
}
function linienBadge(st, d, a = 1) {
  const farbe = LINIE[d.linie] || ART_FARBE[d.art] || '#555555';
  const b = st.addStack();
  b.backgroundColor = col(farbe, a);
  b.cornerRadius = 4;
  b.size = new Size(d.linie.length > 3 ? 36 : 28, 17);
  b.centerAlignContent();
  text(b, d.linie, 11.5, 'b', col('#FFFFFF', a), { min: 0.7 });
  return b;
}
// Live-Countdown (zählt auf dem Homescreen von selbst herunter). Feste Breite, sonst nimmt iOS die ganze Zeile.
function countdown(st, d, g, breite, a = 1, mitUhr = false) {
  const c = st.addStack();
  c.size = new Size(breite, 0);
  if (d.faellt) { c.addSpacer(); text(c, 'fällt aus', g - 2.5, 's', col(HEX.rot, a)); return c; }
  if (d.zeit.getTime() - Date.now() >= 3600e3) {
    // Über eine Stunde: kein Countdown (wäre h:mm:ss), sondern die Uhrzeit.
    c.addSpacer();
    if (!mitUhr) text(c, uhr(d.zeit), g - 0.5, 'm', col('#FFFFFF', 0.64 * a));
    return c;
  }
  const t = c.addDate(d.zeit);
  t.applyTimerStyle();
  t.font = schrift(g, 'zs');
  t.textColor = d.spaet >= 3 ? col(HEX.orange, a) : col('#FFFFFF', a);
  t.rightAlignText();
  t.lineLimit = 1;
  return c;
}
const uhr = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
// blass: Diese Bahn ist zu Fuß nicht mehr zu erreichen.
function abfahrtZeile(st, d, opt) {
  const a = opt.blass ? 0.38 : 1;
  const r = reihe(st, 6);
  linienBadge(r, d, a);
  if (opt.ziel !== false) text(r, kurzZiel(d.ziel), opt.g, 'm', col('#FFFFFF', a), { min: 0.85 });
  r.addSpacer();
  if (opt.uhr) text(r, uhr(d.zeit), opt.g - 1, 'r', d.spaet >= 3 ? col(HEX.orange, a) : col('#FFFFFF', 0.42 * a));
  countdown(r, d, opt.g, opt.breite || 44, a, !!opt.uhr);
  return r;
}
function uLogo(st, g = 12) {
  const b = st.addStack();
  b.size = new Size(g + 4, g + 4);
  b.cornerRadius = 3;
  b.backgroundColor = col('#0065AE');
  b.centerAlignContent();
  text(b, 'U', g, 'b', W);
  return b;
}

function richtung(st, titel, g = 11.5) {
  const t = reihe(st, 4);
  symbol(t, 'arrow.right', g - 2.5, W3);
  text(t, titel, g, 's', W2);
  t.addSpacer();
  return t;
}
async function wAbfahrt(w, fam, ctx) {
  const m = await abfahrtModell(ctx.opts);
  const name = kurzHalt(m.ort.st.name);
  const naechste = m.abf.filter((d) => !d.faellt);
  const erreichbar = (d) => !m.fuss || d.zeit.getTime() >= Date.now() + m.fuss * 60000;
  const blass = (d) => !erreichbar(d);
  // Nach der nächsten Bahn neu laden (iOS entscheidet, wann genau). Der Countdown läuft bis dahin live.
  ctx.refresh = naechste[0] ? new Date(Math.max(Date.now() + 60000, Math.min(naechste[0].zeit.getTime() + 15000, Date.now() + 10 * 60000))) : new Date(Date.now() + 10 * 60000);
  // Fahren alle Bahnen in dieselbe Richtung (Endhaltestelle), steht das Ziel einmal oben statt in jeder Zeile.
  const ziele = [...new Set(m.abf.slice(0, 6).map((d) => kurzZiel(d.ziel)))];
  const einZiel = !m.gruppen && ziele.length === 1 ? ziele[0] : null;
  const ersteJe = m.gruppen ? m.gruppen.map((g) => g.abf.find((d) => !d.faellt && erreichbar(d)) || g.abf[0]) : [naechste.find(erreichbar) || naechste[0]].filter(Boolean);

  if (fam === 'accessoryInline') {
    const d = ersteJe[0];
    text(w, d ? `${d.linie} ${kurzZiel(d.ziel)} ${uhr(d.zeit)}` : `${name}: keine Abfahrten`);
    return;
  }
  if (fam === 'accessoryCircular') {
    const d = ersteJe[0];
    w.addAccessoryWidgetBackground = true;
    w.addSpacer();
    mittig(w, (r) => text(r, d ? d.linie : 'U', 11, 's', W2));
    if (d) {
      const r = reihe(w);
      const t = r.addDate(d.zeit);
      t.applyTimerStyle();
      t.font = schrift(15, 'zs');
      t.textColor = W;
      t.centerAlignText();
      t.minimumScaleFactor = 0.6;
      const z = kurzZiel(d.ziel);
      mittig(w, (q) => text(q, z.length > 11 ? `${z.slice(0, 10)}.` : z, 9, 'r', W2, { min: 0.7 }));
    }
    w.addSpacer();
    return;
  }
  if (fam === 'accessoryRectangular') {
    const k = reihe(w, 4);
    text(k, `U ${name}`, 13, 's');
    k.addSpacer();
    const liste = m.gruppen ? ersteJe : m.abf.filter(erreichbar).slice(0, 2);
    for (const d of liste) {
      const r = reihe(w, 4);
      text(r, `${d.linie} ${kurzZiel(d.ziel)}`, 12.5, 'r', W);
      r.addSpacer();
      countdown(r, d, 12.5, 42);
    }
    w.addSpacer();
    return;
  }
  const k = reihe(w, 5);
  uLogo(k, fam === 'small' ? 11 : 12);
  text(k, name, 13, 's', W, { min: 0.8 });
  k.addSpacer();
  if (m.offline) text(k, `offline · ${uhr(m.offline)}`, 10.5, 'r', col(HEX.orange));
  else if (m.fuss) {
    symbol(k, 'figure.walk', fam === 'small' ? 10 : 11, W3);
    text(k, `${m.fuss} Min.`, fam === 'small' ? 10.5 : 11.5, 'r', W3);
  } else if (m.ort.ohneStandort || m.ort.weit) text(k, m.ort.weit ? 'Zuhause' : 'ohne Standort', 10.5, 'r', W3);
  w.addSpacer(fam === 'large' ? 10 : 8);
  if (!m.abf.length) { leer(w, 'moon.zzz.fill', HEX.tuerkis, 'Keine Abfahrten', 'In der nächsten Zeit fährt hier nichts.'); return; }

  if (fam === 'small') {
    if (m.gruppen) {
      // Zwei Richtungen: je Richtung die nächsten zwei Bahnen nebeneinander.
      for (const gr of m.gruppen) {
        richtung(w, gr.titel, 11);
        w.addSpacer(3);
        const r = reihe(w, 4);
        const [d1, d2] = gr.abf;
        linienBadge(r, d1, blass(d1) ? 0.38 : 1);
        r.addSpacer();
        countdown(r, d1, 13, 42, blass(d1) ? 0.38 : 1);
        if (d2) countdown(r, d2, 13, 46, blass(d2) ? 0.38 : 1);
        w.addSpacer(9);
      }
    } else if (einZiel) {
      richtung(w, einZiel, 11);
      w.addSpacer(4);
      for (const d of m.abf.slice(0, 3)) { abfahrtZeile(w, d, { g: 13, ziel: false, uhr: true, breite: 42, blass: blass(d) }); w.addSpacer(5); }
    } else {
      for (const d of m.abf.slice(0, 4)) { abfahrtZeile(w, d, { g: 12.5, breite: 40, blass: blass(d) }); w.addSpacer(5); }
    }
    w.addSpacer();
    return;
  }
  if (m.gruppen) {
    // Zwei Spalten, eine je Richtung.
    const z = reihe(w, 16);
    z.topAlignContent();
    const n = fam === 'medium' ? 3 : 9;
    for (const gr of m.gruppen) {
      const sp = spalte(z, 0);
      richtung(sp, gr.titel);
      sp.addSpacer(6);
      for (const d of gr.abf.slice(0, n)) { abfahrtZeile(sp, d, { g: 13, ziel: false, uhr: true, breite: 44, blass: blass(d) }); sp.addSpacer(fam === 'medium' ? 5 : 7); }
    }
    w.addSpacer();
    return;
  }
  if (einZiel) {
    // Eine Richtung (z. B. am Campus): zwei Spalten mit den nächsten Bahnen.
    richtung(w, einZiel);
    w.addSpacer(6);
    const n = fam === 'medium' ? 3 : 9;
    const z = reihe(w, 16);
    z.topAlignContent();
    for (let s = 0; s < 2; s++) {
      const sp = spalte(z, 0);
      for (const d of m.abf.slice(s * n, (s + 1) * n)) { abfahrtZeile(sp, d, { g: 13, ziel: false, uhr: true, breite: 44, blass: blass(d) }); sp.addSpacer(fam === 'medium' ? 5 : 7); }
      if (m.abf.length <= s * n) sp.addSpacer();
    }
    w.addSpacer();
    return;
  }
  const n = fam === 'medium' ? 4 : 12;
  for (const d of m.abf.slice(0, n)) { abfahrtZeile(w, d, { g: 13, uhr: true, breite: 46, blass: blass(d) }); w.addSpacer(fam === 'medium' ? 4 : 6); }
  w.addSpacer();
}

/* ---------- Fehler und Hinweise ---------- */
function wHinweis(w, fam, titel, unter, sym = 'exclamationmark.triangle.fill', farbe = HEX.orange) {
  if (fam === 'accessoryInline') { text(w, titel); return; }
  if (ZUBEHOER.includes(fam)) {
    w.addSpacer();
    mittig(w, (r) => symbol(r, sym, 14, W));
    mittig(w, (r) => text(r, titel, 11, 's', W, { mitte: true, zeilen: 2, min: 0.7 }));
    w.addSpacer();
    return;
  }
  w.addSpacer();
  const r = reihe(w);
  symbol(r, sym, 18, col(farbe));
  r.addSpacer();
  w.addSpacer(6);
  zeileText(w, titel, 13, 's', W, { zeilen: 2 });
  w.addSpacer(3);
  zeileText(w, unter, 11.5, 'r', W2, { zeilen: fam === 'small' ? 5 : 3, min: 0.8 });
  w.addSpacer();
}

/* ---------- Aufbau ---------- */
const TYPEN = {
  aufgaben: { dateien: ['einstellungen.json', 'regeln.json', 'aufgaben.json'], bau: wAufgaben, titel: 'Aufgaben' },
  budget: { dateien: ['einstellungen.json', 'kosten.json', 'kategorien.json', 'dauerkosten.json'], bau: wBudget, titel: 'Budget' },
  einkauf: { dateien: ['einkauf.json'], bau: wEinkauf, titel: 'Einkauf' },
  woche: { dateien: ['einstellungen.json', 'regeln.json', 'aufgaben.json'], bau: wWoche, titel: 'Studienwoche' },
  uebersicht: { dateien: ['einstellungen.json', 'regeln.json', 'aufgaben.json', 'kosten.json', 'kategorien.json', 'dauerkosten.json', 'einkauf.json'], bau: wUebersicht, titel: 'Übersicht' },
  abfahrt: { dateien: [], bau: wAbfahrt, titel: 'Abfahrten' },
};
const ALIAS = {
  aufgaben: 'aufgaben', aufgabe: 'aufgaben', todo: 'aufgaben', todos: 'aufgaben', heute: 'aufgaben', studium: 'aufgaben', leben: 'aufgaben',
  budget: 'budget', finanzen: 'budget', geld: 'budget', kosten: 'budget', ausgaben: 'budget',
  einkauf: 'einkauf', einkaufen: 'einkauf', einkaufsliste: 'einkauf', liste: 'einkauf',
  woche: 'woche', kw: 'woche', fortschritt: 'woche', semester: 'woche',
  abfahrt: 'abfahrt', abfahrten: 'abfahrt', mvv: 'abfahrt', mvg: 'abfahrt', ubahn: 'abfahrt', 'u-bahn': 'abfahrt', bahn: 'abfahrt', u6: 'abfahrt',
  uebersicht: 'uebersicht', ubersicht: 'uebersicht', kombi: 'uebersicht', alles: 'uebersicht', start: 'uebersicht',
};
function parameter(p) {
  const roh = String(p || '').trim().split(/[\s,;]+/).filter(Boolean);
  const erstes = (roh[0] || '').toLowerCase().replace(/ü/g, 'ue').replace(/ä/g, 'ae').replace(/ö/g, 'oe');
  const typ = ALIAS[erstes] || 'uebersicht';
  // Zusätze behalten ihre Schreibweise (Haltestellen wie „Münchner Freiheit“), nur klein.
  const opts = (ALIAS[erstes] ? roh.slice(1) : roh).map((x) => x.toLowerCase());
  if (erstes === 'studium' || erstes === 'leben') opts.unshift(erstes);
  return { typ, opts };
}

let MODULE = null;
function neuesWidget(fam) {
  const w = new ListWidget();
  if (!ZUBEHOER.includes(fam)) {
    const g = new LinearGradient();
    g.colors = [col(HEX.bg1), col(HEX.bg2)];
    g.locations = [0, 1];
    g.startPoint = new Point(0, 0);
    g.endPoint = new Point(0.35, 1);
    w.backgroundGradient = g;
    w.setPadding(PAD, PAD, PAD, PAD);
  } else w.setPadding(fam === 'accessoryRectangular' ? 2 : 0, 0, 0, 0);
  w.spacing = 0;
  return w;
}
async function baue(typ, opts, fam) {
  const w = neuesWidget(fam);
  const zubehoer = ZUBEHOER.includes(fam);
  const ctx = { jetzt: new Date(), opts, liste: opts.includes('studium') ? 'studium' : opts.includes('leben') ? 'leben' : null };
  const T = TYPEN[typ];
  try {
    if (T.dateien.length) {
      if (!MODULE) MODULE = await ladeModule();
      const { D, offline } = await ladeDaten(T.dateien);
      Object.assign(ctx, { M: MODULE, D, offline });
    }
    await T.bau(w, fam, ctx);
    // Hinweis im großen Widget, wenn die Daten älter als eine Stunde sind (kein Netz).
    if (ctx.offline && fam === 'large' && Date.now() - ctx.offline.getTime() > 3600e3) {
      w.addSpacer(4);
      zeileText(w, `offline · Stand ${uhr(ctx.offline)}`, 10, 'r', col(HEX.orange));
    }
  } catch (e) {
    const neu = neuesWidget(fam);
    if (e instanceof FehlerToken) wHinweis(neu, fam, e.message === 'Noch nicht verbunden.' ? 'Alltag verbinden' : e.message, 'In Alltag: Einstellungen → Widgets → „Mit Scriptable verbinden“.', 'link', HEX.blau);
    else wHinweis(neu, fam, 'Gerade nicht verfügbar', String(e.message || e));
    neu.refreshAfterDate = new Date(Date.now() + 5 * 60000);
    return neu;
  }
  // Neu laden: Abfahrten nach der nächsten Bahn, sonst alle 15 Minuten und kurz nach Mitternacht.
  const mitternacht = new Date(ctx.jetzt.getFullYear(), ctx.jetzt.getMonth(), ctx.jetzt.getDate() + 1, 0, 1);
  w.refreshAfterDate = ctx.refresh || new Date(Math.min(Date.now() + 15 * 60000, mitternacht.getTime()));
  w.url = `scriptable:///run/${encodeURIComponent(Script.name())}?zeige=${encodeURIComponent([typ, ...opts].join(' '))}`;
  return w;
}

/* ---------- In der App: Einrichtung, Vorschau, Details ---------- */
async function verbinden(q) {
  Keychain.set(KC_TOKEN, q.token.trim());
  if (q.repo) Keychain.set(KC_REPO, q.repo.trim());
  cacheLeeren();
  let fehler = null;
  try { await ghDatei('einstellungen.json'); } catch (e) { fehler = e instanceof FehlerToken ? 'token' : 'netz'; }
  // Einmal nach dem Standort fragen (nur für die Abfahrten nötig).
  try { Location.setAccuracyToHundredMeters(); await Location.current(); } catch (e) { /* abgelehnt */ }
  const a = new Alert();
  a.title = !fehler ? 'Verbunden' : fehler === 'token' ? 'Gespeichert, aber kein Zugriff' : 'Gespeichert';
  a.message = !fehler
    ? 'Jetzt auf dem Homescreen ein Scriptable-Widget hinzufügen, Skript „Alltag“ wählen und als Parameter z. B. aufgaben, budget, einkauf, woche, abfahrt oder übersicht eintragen.'
    : fehler === 'token'
      ? 'Das Token wurde gespeichert, GitHub lehnt es aber ab. Bitte in Alltag das Token prüfen und erneut verbinden.'
      : 'Das Token wurde gespeichert. GitHub war gerade nicht erreichbar, die Widgets versuchen es später von selbst.';
  a.addAction('OK');
  await a.presentAlert();
}

async function vorschau() {
  const typen = Object.keys(TYPEN);
  const a = new Alert();
  a.title = 'Welches Widget?';
  typen.forEach((t) => a.addAction(TYPEN[t].titel));
  a.addCancelAction('Abbrechen');
  const i = await a.presentSheet();
  if (i < 0) return;
  const gr = [['Klein', 'small'], ['Mittel', 'medium'], ['Groß', 'large'], ['Sperrbildschirm rund', 'accessoryCircular'], ['Sperrbildschirm rechteckig', 'accessoryRectangular'], ['Sperrbildschirm Zeile', 'accessoryInline']];
  const b = new Alert();
  b.title = 'Größe';
  gr.forEach(([n]) => b.addAction(n));
  b.addCancelAction('Abbrechen');
  const j = await b.presentSheet();
  if (j < 0) return;
  const fam = gr[j][1];
  const w = await baue(typen[i], [], fam);
  const zeige = { small: 'presentSmall', medium: 'presentMedium', large: 'presentLarge', accessoryCircular: 'presentAccessoryCircular', accessoryRectangular: 'presentAccessoryRectangular', accessoryInline: 'presentAccessoryInline' }[fam];
  if (typeof w[zeige] === 'function') await w[zeige]();
  else await w.presentSmall();
}

// Detailansicht beim Antippen eines Widgets: alles, was im Widget keinen Platz hatte.
async function details(param) {
  const { typ, opts } = parameter(param);
  const t = new UITable();
  t.showSeparators = true;
  const kopf = (s) => { const r = new UITableRow(); r.isHeader = true; r.height = 40; r.addText(s).titleFont = Font.boldSystemFont(15); t.addRow(r); };
  const zeile = (titel, rechts = '', farbe = null, unter = null) => {
    const r = new UITableRow();
    r.height = unter ? 54 : 44;
    if (farbe) { const c = r.addImage(punktBild(10, farbe)); c.widthWeight = 6; c.centerAligned(); }
    const c = r.addText(titel, unter || undefined);
    c.widthWeight = 70;
    c.titleFont = Font.systemFont(15);
    if (unter) c.subtitleColor = Color.gray();
    const c2 = r.addText(rechts);
    c2.widthWeight = 24;
    c2.rightAligned();
    c2.titleColor = Color.gray();
    t.addRow(r);
  };
  try {
    if (typ === 'abfahrt') {
      const m = await abfahrtModell(opts);
      kopf(`${m.ort.st.name}${m.fuss ? ` · ${m.fuss} Min. zu Fuß` : ''}`);
      for (const d of m.abf) zeile(`${d.linie} ${d.ziel}`, d.faellt ? 'fällt aus' : `${uhr(d.zeit)} · ${Math.max(0, Math.round((d.zeit - Date.now()) / 60000))} Min.`, LINIE[d.linie] || ART_FARBE[d.art], d.spaet ? `+${d.spaet} Min. Verspätung` : null);
    } else {
      if (!MODULE) MODULE = await ladeModule();
      const { D } = await ladeDaten(TYPEN.uebersicht.dateien);
      const M = MODULE;
      const jetzt = new Date();
      if (typ === 'aufgaben' || typ === 'uebersicht') {
        const m = aufgabenModell(M, D, jetzt, opts.includes('studium') ? 'studium' : opts.includes('leben') ? 'leben' : null);
        for (const s of [m.S.heute, m.S.morgen, m.S.woche, m.S.nachholen]) {
          if (!s.items.length) continue;
          kopf(`${s.titel} · ${s.items.length}`);
          for (const a of s.items) zeile(kurzTitel(a), s.meta(a), M.T.farbeVon(a));
        }
      }
      if (typ === 'woche') {
        const m = wocheModell(M, D, jetzt);
        kopf(`Studium · KW ${m.kw} · ${m.f} von ${m.g}`);
        for (const x of m.module) zeile(M.T.module()[x.m] ? M.T.module()[x.m].name : x.m, `${x.f}/${x.g}`, x.farbe);
        kopf('Offen');
        for (const a of m.offen) zeile(kurzTitel(a), a.kw ? 'bis So' : M.U.WT[M.U.parseDate(a.datum).getDay()], M.T.farbeVon(a));
      }
      if (typ === 'budget' || typ === 'uebersicht') {
        const b = budgetModell(M, D, jetzt);
        kopf(`${b.monat}: ${b.rest >= 0 ? `${eur(M, b.rest)} übrig` : `${eur(M, -b.rest)} drüber`}`);
        for (const k of b.kats) zeile(k.name, k.budget ? `${eur(M, k.summe)} / ${Math.round(k.budget)}` : eur(M, k.summe), k.farbe);
        if (typ === 'budget') {
          kopf('Ausgaben diesen Monat');
          const f = Object.fromEntries(b.kats.map((k) => [k.name, k.farbe]));
          for (const x of b.letzte) { const d = M.U.parseDate(x.datum); zeile([x.kategorie, x.text].filter(Boolean).join(' · '), M.U.euro(x.betrag), f[x.kategorie] || '#8E8E93', `${d.getDate()}.${d.getMonth() + 1}.`); }
        }
      }
      if (typ === 'einkauf' || typ === 'uebersicht') {
        const e = einkaufModell(D);
        kopf(`Einkauf · ${e.length}`);
        for (const a of e) zeile(a.text, '', HEX.orange);
      }
    }
  } catch (e) {
    kopf('Fehler');
    zeile(String(e.message || e));
  }
  await t.present(false);
}

async function menue() {
  const a = new Alert();
  a.title = 'Alltag-Widgets';
  a.message = holeToken() ? `Verbunden mit ${holeRepo()}. Version ${VERSION}.` : 'Noch nicht verbunden. In Alltag: Einstellungen → Widgets → „Mit Scriptable verbinden“.';
  a.addAction('Vorschau ansehen');
  a.addAction('Standort für Abfahrten erlauben');
  a.addAction(holeToken() ? 'Token ersetzen' : 'Token einfügen');
  a.addAction('Zwischenspeicher leeren');
  a.addCancelAction('Schließen');
  const i = await a.presentSheet();
  if (i === 0) await vorschau();
  if (i === 1) {
    try { await Location.current(); } catch (e) { /* abgelehnt */ }
  }
  if (i === 2) {
    const b = new Alert();
    b.title = 'Token einfügen';
    b.message = 'Dasselbe GitHub-Token wie in Alltag (Einstellungen → Verbindung).';
    const vorschlag = (Pasteboard.pasteString() || '').trim();
    b.addSecureTextField('github_pat_…', /^(github_pat_|ghp_)/.test(vorschlag) ? vorschlag : '');
    b.addAction('Speichern');
    b.addCancelAction('Abbrechen');
    if ((await b.presentAlert()) === 0 && b.textFieldValue(0).trim()) await verbinden({ token: b.textFieldValue(0) });
  }
  if (i === 3) cacheLeeren();
}

async function start() {
  const q = args.queryParameters || {};
  if (q.token) { await verbinden(q); Script.complete(); return; }
  const imWidget = config.runsInWidget || config.runsInAccessoryWidget;
  if (imWidget) {
    const { typ, opts } = parameter(args.widgetParameter);
    const w = await baue(typ, opts, config.widgetFamily || 'small');
    Script.setWidget(w);
  } else if (q.zeige) {
    await details(q.zeige);
  } else {
    await menue();
  }
  Script.complete();
}

await start();
