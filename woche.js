// Tab „Woche“: Wochenplan zum aktiven Planen. Tagesansicht mit freien Fenstern, Blöcke anlegen,
// verschieben (lange drücken und ziehen), Dauer ändern (unterer Rand), fixieren; Wochenbilanz mit Zielen; Checklisten.
import { F, aendereOp } from './shared/core.js';
import { modulFarbe, module, offene, ueberfaellig, kwVon } from './shared/tasks.js';
import { icon } from './shared/icons.js';
import { toast } from './shared/app.js';
import { haptik } from './shared/bewegung.js';
import { esc, uid, isoZeit, isoDate, pad, WT, WT_LANG, kwKey, addDays, montag } from './shared/util.js';

const $ = (id) => document.getElementById(id);
const D = () => F['woche.json'] || {};
const min = (t) => { const [h, m] = (t || '0:0').split(':').map(Number); return h * 60 + m; };
const hm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const dauer = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}` : `${m} min`);
const stunden = (m) => `${(Math.round(m / 6) / 10).toLocaleString('de-DE')} h`;
const tagVon = (d) => d.getDay() || 7;
const TYP = { VO: 'Vorlesung', 'ZÜ': 'Zentralübung', 'TÜ': 'Tutorübung' };
const ARTEN = [
  ['uni', 'Uni', '#64d2ff'], ['lernen', 'Lernen', '#5e5ce6'], ['gym', 'Gym', '#ff375f'], ['cardio', 'Cardio', '#30d158'],
  ['frei', 'Freizeit', '#ff9f0a'], ['essen', 'Essen', '#98989d'], ['heim', 'Heimfahrt', '#bf5af2'], ['packen', 'Packen', '#30b0c7'], ['fertig', 'Fertigmachen', '#ac8e68'], ['sonst', 'Sonstiges', '#8e8e93'],
];
const ART = Object.fromEntries(ARTEN.map(([k, n, f]) => [k, { name: n, farbe: f }]));
const farbe = (b) => ((b.art === 'uni' || b.art === 'lernen') && b.modul ? modulFarbe(b.modul) : ART[b.art]?.farbe || '#8e8e93');
const titel = (b) => (b.art === 'uni' && b.modul ? `${b.modul} ${TYP[b.typ] || b.typ || ''}`.trim() : b.titel || ART[b.art]?.name || 'Block');

let ctx = null;
const sitz = { variante: null, tag: null, liste: null, bearbeiten: false, entwurf: null, neu: false, nachZug: 0 };

/* ---------- Woche: Heimfahrt und Blöcke ---------- */
// Am Wochenende plant man schon die kommende Woche
const basis = () => { const j = new Date(); return tagVon(j) > 5 ? addDays(montag(j), 7) : j; };
const wocheEintrag = (d) => (D().wochen || []).find((w) => w.id === kwKey(d));
const heimDiese = (d = basis()) => !!wocheEintrag(d)?.heim;
// Donnerstag und Freitag gibt es zweimal: normale Woche und Heimfahrt-Woche.
const HAT_VARIANTE = (tag) => tag >= 4;
const wocheVariante = (d = basis()) => (heimDiese(d) ? 'heim' : 'bleiben');
const varianteFuer = (tag) => (HAT_VARIANTE(tag) ? wocheVariante() : null);
const sichtbar = (b, v) => !b.nur || !v || b.nur === v;
function bloeckeAm(tag, v = varianteFuer(tag)) {
  return (D().bloecke || []).filter((b) => b.tag === tag && !b.geloescht && sichtbar(b, v)).sort((a, b) => min(a.von) - min(b.von));
}
const daheim = () => false;
function heimUmschalten() {
  const d = basis();
  const id = kwKey(d);
  const w = wocheEintrag(d);
  const an = !w?.heim;
  if (w) aendereOp('woche.json', { liste: 'wochen', ids: [id], felder: { heim: an } }, 'Heimfahrt geändert').catch(() => {});
  else aendereOp('woche.json', { liste: 'wochen', neu: { id, heim: an } }, 'Heimfahrt geändert').catch(() => {});
  sitz.variante = null;
  haptik();
  render();
}
/* ---------- Checklisten: Durchgänge ---------- */
const listen = () => (D().listen || []).filter((l) => !l.geloescht);
const listeVon = (id) => listen().find((l) => l.id === id);
const laeufe = (lid) => (D().laeufe || []).filter((l) => l.liste === lid).sort((a, b) => (b.start || '').localeCompare(a.start || ''));
const ZWOELF_H = 12 * 3600 * 1000;
// Was die Liste gerade zeigt: laufender Durchgang, ein frisch beendeter (bis 12 h danach) oder keiner.
function aktuell(lid) {
  const l = laeufe(lid)[0];
  if (!l) return null;
  if (!l.ende) return l;
  if (!l.abgebrochen && Date.now() - new Date(l.ende).getTime() < ZWOELF_H) return l;
  return null;
}
function fortschritt(lid) {
  const li = listeVon(lid);
  const n = li?.punkte?.length || 0;
  const l = aktuell(lid);
  const k = l ? li.punkte.filter((p) => l.haken?.[p.id]).length : 0;
  return { n, k, lauf: l };
}
const zeitKurz = (iso) => {
  const d = new Date(iso);
  const h = new Date();
  const gleich = d.toDateString() === h.toDateString();
  return gleich ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : `${WT[d.getDay()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const datumKurz = (iso) => { const d = new Date(iso); return `${WT[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`; };

function abhaken(lid, pid) {
  const li = listeVon(lid);
  if (!li) return;
  const jetzt = isoZeit(new Date());
  const l = aktuell(lid);
  if (!l) {
    const neu = { id: uid('l'), liste: lid, start: jetzt, ende: null, haken: { [pid]: jetzt } };
    aendereOp('woche.json', { liste: 'laeufe', neu }, `${li.titel}: abgehakt`, true).catch(() => {});
    haptik();
    return pruefeFertig(lid);
  }
  const haken = { ...(l.haken || {}) };
  if (haken[pid]) delete haken[pid]; else { haken[pid] = jetzt; haptik(); }
  const fertig = li.punkte.every((p) => haken[p.id]);
  aendereOp('woche.json', { liste: 'laeufe', ids: [l.id], felder: { haken, ende: fertig ? (l.ende || jetzt) : null } }, `${li.titel}: abgehakt`, true).catch(() => {});
  if (fertig && !l.ende) toast(`${li.titel} komplett`);
  zeichneListe();
  render();
}
function pruefeFertig(lid) {
  const li = listeVon(lid);
  const l = aktuell(lid);
  if (l && li.punkte.every((p) => l.haken?.[p.id]) && !l.ende) {
    aendereOp('woche.json', { liste: 'laeufe', ids: [l.id], felder: { ende: isoZeit(new Date()) } }, `${li.titel} fertig`, true).catch(() => {});
    toast(`${li.titel} komplett`);
  }
  zeichneListe();
  render();
}
function neuStarten(lid) {
  const l = laeufe(lid)[0];
  if (!l) return;
  const felder = l.ende ? { abgebrochen: true } : { ende: isoZeit(new Date()), abgebrochen: true };
  // Ein vollständiger Durchgang bleibt vollständig, er wird nur nicht mehr angezeigt
  if (l.ende && listeVon(lid).punkte.every((p) => l.haken?.[p.id])) felder.abgebrochen = false, felder.ausgeblendet = true;
  aendereOp('woche.json', { liste: 'laeufe', ids: [l.id], felder }, 'Liste neu gestartet', true).catch(() => {});
  zeichneListe();
  render();
}

/* ---------- Offene Uni-Aufgaben der Woche ---------- */
function offenDieseWoche(d = new Date()) {
  const ende = isoDate(addDays(montag(d), 6));
  const kw = kwKey(d);
  return offene(F['aufgaben.json']?.aufgaben || [], 'studium', d).filter((a) => ueberfaellig(a, d) || kwVon(a) === kw || (a.faellig && a.faellig <= ende) || (a.datum && a.datum <= ende));
}

/* ---------- Ziele ---------- */
const ZIELE = { gym: { name: 'Gym', schritt: 1, einheit: '×', std: 3 }, cardio: { name: 'Cardio', schritt: 15, einheit: 'min', std: 60 } };
const ziel = (k) => (D().ziele || []).find((z) => z.id === k)?.wert ?? ZIELE[k].std;
function zielAendern(k, richtung) {
  const w = Math.max(0, ziel(k) + richtung * ZIELE[k].schritt);
  if ((D().ziele || []).some((z) => z.id === k)) aendereOp('woche.json', { liste: 'ziele', ids: [k], felder: { wert: w } }, 'Ziel geändert', true).catch(() => {});
  else aendereOp('woche.json', { liste: 'ziele', neu: { id: k, wert: w } }, 'Ziel geändert', true).catch(() => {});
  haptik();
  render();
}

/* ---------- Tagesansicht ---------- */
const T0 = 6 * 60; const T1 = 24 * 60; const PX = 1.15; const RASTER = 15;
const y = (m) => (m - T0) * PX;
const SCHLAF = 8 * 60;

/* ---------- Tagesrahmen: Aufstehen fest pro Tag, Schlafen = nächstes Aufstehen minus 8 h ---------- */
const rahmenId = (tag, v = varianteFuer(tag)) => (v === 'heim' ? `${tag}-heim` : String(tag));
function aufstehen(tag, v = varianteFuer(tag)) {
  const r = (D().rahmen || []).find((x) => x.id === rahmenId(tag, v));
  if (r?.auf) return min(r.auf);
  const erster = bloeckeAm(tag, v)[0];
  return erster ? Math.max(T0, min(erster.von) - 90) : null;
}
function schlafen(tag, v = varianteFuer(tag)) {
  if (aufstehen(tag, v) == null) return null;
  const r = (D().rahmen || []).find((x) => x.id === rahmenId(tag, v));
  if (r?.schlaf) { const m = min(r.schlaf); return m < 12 * 60 ? m + 24 * 60 : m; }
  // Donnerstag in Moosbach-Woche und Freitag: kein Unitag danach, also 16 h nach dem Aufstehen
  const morgen = tag < 5 ? aufstehen(tag + 1, tag + 1 >= 4 ? wocheVariante() : null) : null;
  return morgen != null ? morgen + 24 * 60 - SCHLAF : aufstehen(tag, v) + 16 * 60;
}
function luecken(bl, tag) {
  const res = [];
  const a = tag ? aufstehen(tag) : null;
  const z = tag && schlafen(tag) != null ? Math.min(schlafen(tag), T1) : null;
  let ende = a ?? 8 * 60;
  const schluss = z ?? 22 * 60;
  for (const b of bl) {
    if (min(b.von) - ende >= 30) res.push([ende, Math.min(min(b.von), schluss)]);
    ende = Math.max(ende, min(b.bis));
  }
  if (schluss - ende >= 30) res.push([ende, schluss]);
  return res.filter(([x, w]) => w - x >= 30);
}
function blockHtml(b, tag) {
  const von = min(b.von); const bis = min(b.bis);
  const h = Math.max((bis - von) * PX, 22);
  const klein = h < 64;
  let zweite = `${b.von}–${b.bis}${b.ort ? ` · ${esc(b.ort)}` : ''}`;
  if (b.offen && !daheim(tag)) { const n = offenDieseWoche().length; zweite = `${b.von}–${b.bis} · ${n ? `${n} offen` : 'nichts offen'}`; }
  const li = b.liste && listeVon(b.liste);
  let liHtml = '';
  let liKurz = '';
  if (li) {
    const f = fortschritt(li.id);
    const stand = f.lauf?.ende ? 'fertig' : `${f.k}/${f.n}`;
    // Nur bei genug Höhe als eigene Zeile, sonst kompakt neben dem Titel
    if (h >= 100) liHtml = `<span class="w-blk-liste" data-liste="${esc(li.id)}">${icon(f.lauf?.ende ? 'check' : 'liste', 13, 2.4)}${esc(li.titel)} ${stand}</span>`;
    else liKurz = `<span class="w-blk-liste kurz" data-liste="${esc(li.id)}">${icon(f.lauf?.ende ? 'check' : 'liste', 12, 2.4)}${stand}</span>`;
  }
  return `<div class="w-blk${b.gesperrt ? ' fix' : ''}${klein ? ' klein' : ''} art-${b.art}" data-block="${esc(b.id)}" style="top:${y(von)}px;height:${h - 3}px;--c:${farbe(b)}">
    <div class="w-blk-zeile"><b>${esc(titel(b))}</b>${klein && h >= 30 ? `<em>${b.von}–${b.bis}</em>` : ''}${b.gesperrt ? icon('schloss', 12, 2.4) : ''}${liKurz}</div>
    ${klein ? '' : `<span>${zweite}</span>`}${liHtml}${b.gesperrt || h < 50 ? '' : '<i class="w-griff"></i>'}</div>`;
}
function tagHtml(tag) {
  const d = addDays(montag(basis()), tag - 1);
  const bl = bloeckeAm(tag);
  const jetzt = new Date();
  const istHeute = isoDate(d) === isoDate(jetzt);
  const jm = jetzt.getHours() * 60 + jetzt.getMinutes();
  const frei = luecken(bl, tag);
  const auf = bl.length ? aufstehen(tag) : null;
  const zuBettEcht = bl.length ? schlafen(tag) : null;
  const zuBett = zuBettEcht == null ? null : Math.min(zuBettEcht, T1);
  const rahmenHtml = auf == null ? '' : `<div class="w-rahmen auf" style="top:${y(auf)}px"><button data-rahmen="${tag}">${icon('wecker', 13, 2.3)}Aufstehen <b>${hm(auf)}</b></button></div>
    <div class="w-nacht" style="top:0;height:${y(auf)}px"></div>
    <div class="w-rahmen ab" style="top:${y(zuBett)}px"><button data-rahmen="${tag}">${icon('mond', 13, 2.3)}Schlafen <b>${hm(zuBettEcht % 1440)}</b>${(D().rahmen || []).find((x) => x.id === rahmenId(tag))?.schlaf ? '' : '<small>8 h Schlaf</small>'}</button></div>
    <div class="w-nacht" style="top:${y(zuBett)}px;height:${y(T1) - y(zuBett)}px"></div>`;
  const freiMin = frei.reduce((s, [a, b]) => s + b - a, 0);
  let linien = '';
  for (let m = T0; m <= T1; m += 60) linien += `<div class="w-std" style="top:${y(m)}px"><span>${pad(m / 60)}</span></div>`;
  const freiHtml = frei.map(([a, b]) => `<button class="w-frei" data-frei="${a}-${b}" style="top:${y(a) + 2}px;height:${(b - a) * PX - 5}px">${icon('plus', 14, 2.6)}<span>${hm(a)}–${hm(b)} · ${dauer(b - a)} frei</span></button>`).join('');
  const jetztHtml = istHeute && jm > T0 && jm < T1 ? `<i class="w-jetzt" style="top:${y(jm)}px"></i>` : '';
  const v = varianteFuer(tag);
  const wahl = v ? `<div class="segment w-variante" style="--n:2;--i:${v === 'heim' ? 1 : 0}"><button data-variante="bleiben" class="${v === 'bleiben' ? 'an' : ''}">Garching</button><button data-variante="heim" class="${v === 'heim' ? 'an' : ''}">Moosbach</button></div>` : '';
  return `<div class="w-tagkopf"><div><b>${WT_LANG[tag % 7]}</b><span>${d.getDate()}.${d.getMonth() + 1}.${istHeute ? ' · heute' : ''}</span></div><span class="w-tagsumme">${!bl.length && v === 'heim' ? 'daheim' : `${dauer(freiMin)} frei`}</span></div>${wahl}
  <div class="w-tag${daheim(tag) ? ' zu' : ''}" id="w-tag" data-tag="${tag}" style="height:${y(T1)}px">${linien}${rahmenHtml}${freiHtml}${bl.map((b) => blockHtml(b, tag)).join('')}${jetztHtml}</div>`;
}
function tageHtml() {
  const mo = montag(basis());
  const heute = isoDate(new Date());
  const H = 64; const M0 = 6 * 60; const M1 = 23 * 60; const s = H / (M1 - M0);
  let html = '<div class="w-tage">';
  for (let t = 1; t <= 5; t++) {
    const d = addDays(mo, t - 1);
    const striche = bloeckeAm(t, HAT_VARIANTE(t) ? wocheVariante() : null).map((b) => `<i class="${b.art === 'essen' ? 'essen' : ''}" style="top:${(Math.max(min(b.von), M0) - M0) * s}px;height:${Math.max(2, (Math.min(min(b.bis), M1) - Math.max(min(b.von), M0)) * s - 1)}px;background:${farbe(b)}"></i>`).join('');
    const weg = HAT_VARIANTE(t) && wocheVariante() === 'heim' && !bloeckeAm(t).length;
    html += `<button class="w-tagknopf${weg ? ' daheim' : ''}${t === sitz.tag ? ' an' : ''}${isoDate(d) === heute ? ' heute' : ''}" data-tagwahl="${t}"><b>${WT[t % 7]}</b><span>${d.getDate()}</span><div class="w-mini" style="height:${H}px">${striche}</div></button>`;
  }
  return `${html}</div>`;
}
function bilanzHtml() {
  let uni = 0; let lernen = 0; let gym = 0; let cardio = 0; let abende = 0;
  for (let t = 1; t <= 5; t++) {
    const bl = bloeckeAm(t, HAT_VARIANTE(t) ? wocheVariante() : null);
    for (const b of bl) {
      const m = min(b.bis) - min(b.von);
      if (b.art === 'uni') uni += m;
      else if (b.art === 'lernen') lernen += m;
      else if (b.art === 'gym') gym += 1;
      else if (b.art === 'cardio') cardio += m;
    }
    if (!bl.some((b) => b.art !== 'frei' && min(b.bis) > 18 * 60 + 30)) abende += 1;
  }
  const ist = { gym, cardio };
  const zeile = (name, wert, extra = '') => `<div class="w-bil"><span>${name}</span><b>${wert}</b>${extra}</div>`;
  const zielZeile = (k) => {
    const z = ziel(k); const i = ist[k];
    const anteil = z ? Math.min(1, i / z) : 1;
    return `<div class="w-bil ziel${i >= z ? ' ok' : ''}"><span>${ZIELE[k].name}</span><b>${i}${k === 'cardio' ? ' min' : '×'} <small>von ${z}${k === 'cardio' ? ' min' : ''}</small></b>
      <div class="w-stepper"><button data-ziel="${k}" data-r="-1" aria-label="Ziel senken">−</button><button data-ziel="${k}" data-r="1" aria-label="Ziel erhöhen">+</button></div>
      <div class="w-bil-balken"><i style="width:${anteil * 100}%"></i></div></div>`;
  };
  return `<div class="gruppe-titel"><span>Wochenbilanz</span></div><div class="gruppe w-bilanz">
    ${zeile('Uni-Termine', stunden(uni))}${zeile('Selbst lernen', stunden(lernen))}${zielZeile('gym')}${zielZeile('cardio')}${zeile('Freie Abende', `${abende} von 5`)}</div>`;
}
function heimHtml() {
  const an = heimDiese();
  return `<div class="gruppe"><button class="zeile w-heim" data-heim><span class="haupt">Diese Woche heimfahren<small>${an ? 'Do und Fr laufen nach dem Heimfahrt-Plan' : 'Do und Fr laufen nach dem normalen Plan'}</small></span><span class="schalter${an ? ' an' : ''}"></span></button></div>`;
}

/* ---------- Render ---------- */
export function render() {
  const el = $('woche-inhalt');
  if (!el) return;
  if (!sitz.tag) sitz.tag = Math.min(tagVon(new Date()), 5) > 0 && tagVon(new Date()) <= 5 ? tagVon(new Date()) : 1;
  const scroll = window.scrollY;
  el.innerHTML = tageHtml() + tagHtml(sitz.tag) + bilanzHtml() + listenHtml();
  window.scrollTo(0, scroll);
}

/* ---------- Ziehen: verschieben und Dauer ändern ---------- */
let zug = null;
function zugStart(e) {
  const blk = e.target.closest('.w-blk');
  if (!blk || blk.classList.contains('fix') || e.target.closest('[data-liste]')) return;
  const b = (D().bloecke || []).find((x) => x.id === blk.dataset.block);
  if (!b) return;
  const modus = e.target.closest('.w-griff') ? 'dauer' : 'schieben';
  // Beides erst nach kurzem Festhalten, damit beim Scrollen nichts verrutscht
  zug = { blk, b, modus, y0: e.clientY, x0: e.clientX, aktiv: false, von: min(b.von), bis: min(b.bis), id: e.pointerId };
  zug.timer = setTimeout(aktivieren, modus === 'dauer' ? 350 : 420);
}
function aktivieren() {
  if (!zug) return;
  zug.aktiv = true;
  zug.blk.classList.add('zieht', zug.modus);
  try { zug.blk.setPointerCapture(zug.id); } catch { /* egal */ }
  haptik();
}
function zugBewegung(e) {
  if (!zug) return;
  const dy = e.clientY - zug.y0;
  if (!zug.aktiv) {
    if (Math.abs(dy) > 8 || Math.abs(e.clientX - zug.x0) > 8) { clearTimeout(zug.timer); zug = null; }
    return;
  }
  const dm = Math.round(dy / PX / RASTER) * RASTER;
  if (zug.modus === 'schieben') {
    const laenge = zug.bis - zug.von;
    const v = Math.min(Math.max(zug.von + dm, 6 * 60), 23 * 60 - laenge);
    zug.neuVon = v; zug.neuBis = v + laenge;
  } else {
    zug.neuVon = zug.von;
    zug.neuBis = Math.min(Math.max(zug.bis + dm, zug.von + RASTER), 23 * 60);
  }
  zug.blk.style.top = `${y(zug.neuVon)}px`;
  zug.blk.style.height = `${(zug.neuBis - zug.neuVon) * PX - 3}px`;
  const sp = zug.blk.querySelector(':scope > span') || zug.blk.querySelector('.w-blk-zeile em');
  if (sp) sp.textContent = `${hm(zug.neuVon)}–${hm(zug.neuBis)}`;
}
function zugEnde() {
  if (!zug) return;
  clearTimeout(zug.timer);
  const z = zug;
  zug = null;
  if (!z.aktiv) return;
  sitz.nachZug = Date.now();
  z.blk.classList.remove('zieht', 'dauer', 'schieben');
  if (z.neuVon == null || (z.neuVon === z.von && z.neuBis === z.bis)) { render(); return; }
  aendereOp('woche.json', { liste: 'bloecke', ids: [z.b.id], felder: { von: hm(z.neuVon), bis: hm(z.neuBis) } }, 'Block verschoben').catch(() => {});
  haptik();
  render();
}

/* ---------- Blatt: Block bearbeiten oder anlegen ---------- */
function blockBlatt(id, vorlage) {
  const b = id ? (D().bloecke || []).find((x) => x.id === id) : null;
  if (id && !b) return;
  sitz.neu = !b;
  sitz.entwurf = b ? { ...b } : { id: uid('b'), tag: sitz.tag, art: 'cardio', titel: '', ...vorlage };
  zeichneBlock();
  ctx.oeffne('blatt-wblock');
}
function zeichneBlock() {
  const e = sitz.entwurf;
  const mod = Object.keys(module());
  const chips = (name, liste, wert) => `<div class="chips w-chips" data-feld="${name}">${liste.map(([k, n, f]) => `<button class="chip${wert === k ? ' an' : ''}" data-w="${esc(k)}"${f ? ` style="--c:${f}"` : ''}>${esc(n)}</button>`).join('')}</div>`;
  $('wb-titel').textContent = sitz.neu ? 'Neuer Block' : titel(e);
  let html = `<div class="unterlabel">Art</div>${chips('art', ARTEN.map(([k, n, f]) => [k, n, f]), e.art)}`;
  if (e.art === 'uni' || e.art === 'lernen') html += `<div class="unterlabel">Modul</div>${chips('modul', [['', 'Keins'], ...mod.map((m) => [m, m, modulFarbe(m)])], e.modul || '')}`;
  if (e.art === 'uni') html += `<div class="unterlabel">Typ</div>${chips('typ', [['VO', 'Vorlesung'], ['ZÜ', 'Zentralübung'], ['TÜ', 'Tutorübung']], e.typ)}`;
  else html += `<div class="gruppe w-feldgr"><div class="zeile"><input class="feld" data-f="titel" value="${esc(e.titel || '')}" placeholder="${esc(ART[e.art]?.name || 'Titel')}" autocomplete="off"></div></div>`;
  html += `<div class="unterlabel">Tag</div>${chips('tag', [1, 2, 3, 4, 5].map((t) => [String(t), WT_LANG[t % 7].slice(0, 2)]), String(e.tag))}
  <div class="gruppe w-feldgr"><div class="zeile"><span class="haupt">Beginn</span><input type="time" class="datumfeld" data-f="von" step="900" value="${e.von || ''}"></div>
  <div class="zeile"><span class="haupt">Ende</span><input type="time" class="datumfeld" data-f="bis" step="900" value="${e.bis || ''}"></div>
  <div class="zeile"><input class="feld" data-f="ort" value="${esc(e.ort || '')}" placeholder="Ort oder Notiz" autocomplete="off"></div></div>
  <div class="unterlabel">Checkliste</div>${chips('liste', [['', 'Keine'], ...listen().map((l) => [l.id, l.titel, l.farbe])], e.liste || '')}
  <div class="gruppe w-feldgr"><button class="zeile w-heim" data-fix><span class="haupt">Fixieren<small>Lässt sich dann nicht mehr verschieben</small></span><span class="schalter${e.gesperrt ? ' an' : ''}"></span></button></div>
  ${HAT_VARIANTE(e.tag) ? `<p class="w-hinweis">Gilt für die ${(sitz.neu ? varianteFuer(e.tag) : e.nur || varianteFuer(e.tag)) === 'heim' ? 'Heimfahrt-Woche' : 'normale Woche'}.</p>` : ''}
  ${sitz.neu ? '' : '<button class="loeschknopf" id="wb-loeschen">Block löschen</button>'}`;
  $('wb-inhalt').innerHTML = html;
}
function rahmenBlatt(tag) {
  const r = (D().rahmen || []).find((x) => x.id === rahmenId(tag)) || {};
  sitz.neu = false;
  sitz.entwurf = { rahmen: true, tag, id: rahmenId(tag), auf: hm(aufstehen(tag)), schlaf: r.schlaf || '', autoSchlaf: !r.schlaf };
  zeichneRahmen();
  ctx.oeffne('blatt-wblock');
}
function zeichneRahmen() {
  const e = sitz.entwurf;
  $('wb-titel').textContent = `${WT_LANG[e.tag % 7]} · Tagesrahmen`;
  const auto = schlafen(e.tag) % 1440;
  $('wb-inhalt').innerHTML = `<div class="gruppe w-feldgr"><div class="zeile"><span class="haupt">Aufstehen</span><input type="time" class="datumfeld" data-rf="auf" step="900" value="${e.auf}"></div></div>
  <div class="gruppe w-feldgr"><button class="zeile w-heim" data-autoschlaf><span class="haupt">Schlafen automatisch<small>8 h vor dem nächsten Aufstehen</small></span><span class="schalter${e.autoSchlaf ? ' an' : ''}"></span></button>
  ${e.autoSchlaf ? '' : `<div class="zeile"><span class="haupt">Schlafen</span><input type="time" class="datumfeld" data-rf="schlaf" step="900" value="${e.schlaf || hm(auto)}"></div>`}</div>`;
}
function rahmenSichern() {
  const e = sitz.entwurf;
  if (!e.auf) { toast('Bitte eine Aufstehzeit wählen'); return; }
  const felder = { auf: e.auf };
  const weg = [];
  if (!e.autoSchlaf && e.schlaf) felder.schlaf = e.schlaf; else weg.push('schlaf');
  if ((D().rahmen || []).some((x) => x.id === e.id)) aendereOp('woche.json', { liste: 'rahmen', ids: [e.id], felder, weg }, 'Tagesrahmen geändert').catch(() => {});
  else aendereOp('woche.json', { liste: 'rahmen', neu: { id: e.id, ...felder } }, 'Tagesrahmen geändert').catch(() => {});
  ctx.schliesse();
  render();
}
function blockSichern() {
  if (sitz.entwurf?.rahmen) { rahmenSichern(); return; }
  const e = sitz.entwurf;
  if (!e) return;
  if (!e.von || !e.bis || min(e.bis) <= min(e.von)) { toast('Ende muss nach dem Beginn liegen'); return; }
  if (e.art === 'uni' && !e.modul) { toast('Bitte ein Modul wählen'); return; }
  const sauber = { ...e };
  for (const k of Object.keys(sauber)) if (sauber[k] === '' || sauber[k] == null || sauber[k] === false) delete sauber[k];
  if (HAT_VARIANTE(sauber.tag)) sauber.nur = sitz.neu || !e.nur ? varianteFuer(sauber.tag) : e.nur; else delete sauber.nur;
  if (sauber.art !== 'uni') delete sauber.typ;
  if (sauber.art !== 'uni' && sauber.art !== 'lernen') { delete sauber.modul; delete sauber.modul2; }
  if (sitz.neu) aendereOp('woche.json', { liste: 'bloecke', neu: sauber }, 'Block angelegt').catch(() => {});
  else {
    const alt = (D().bloecke || []).find((x) => x.id === e.id) || {};
    const weg = Object.keys(alt).filter((k) => !(k in sauber));
    aendereOp('woche.json', { liste: 'bloecke', ids: [e.id], felder: sauber, weg }, 'Block geändert').catch(() => {});
  }
  sitz.tag = e.tag;
  ctx.schliesse();
  render();
}
function listenHtml() {
  const ls = listen();
  return `<div class="gruppe-titel"><span>Checklisten</span><span class="zahl">${ls.length}</span></div><div class="gruppe">${ls.map((li) => {
    const f = fortschritt(li.id);
    const letzter = laeufe(li.id).find((l) => l.ende && !l.abgebrochen);
    const info = f.lauf && !f.lauf.ende ? `läuft · ${f.k}/${f.n}` : f.lauf?.ende ? `fertig ${zeitKurz(f.lauf.ende)}` : letzter ? `zuletzt ${datumKurz(letzter.ende)}` : `${f.n} Punkte`;
    return `<button class="zeile w-li-zeile" data-liste="${esc(li.id)}" style="--c:${li.farbe || '#8e8e93'}"><span class="w-li-ic">${icon('liste', 17, 2.3)}</span><span class="haupt">${esc(li.titel)}</span><span class="neben">${info}</span>${icon('pfeil', 16, 2.4)}</button>`;
  }).join('')}<button class="zeile w-li-zeile neu" data-neue-liste><span class="w-li-ic">${icon('plus', 16, 2.6)}</span><span class="haupt">Neue Checkliste</span></button></div>`;
}
/* ---------- Blatt: Checkliste ---------- */
function listeBlatt(id, bearbeiten = false) {
  sitz.liste = id;
  sitz.bearbeiten = bearbeiten;
  zeichneListe();
  ctx.oeffne('blatt-wliste');
}
function zeichneListe() {
  const li = listeVon(sitz.liste);
  if (!li) return;
  const f = fortschritt(li.id);
  const l = f.lauf;
  $('wl-titel').textContent = li.titel;
  $('wl-bearbeiten').textContent = sitz.bearbeiten ? 'Fertig' : 'Bearbeiten';
  const abschnitte = [];
  for (const p of li.punkte) { let a = abschnitte.find((x) => x.ab === (p.ab || '')); if (!a) abschnitte.push(a = { ab: p.ab || '', punkte: [] }); a.punkte.push(p); }
  if (sitz.bearbeiten && !abschnitte.length) abschnitte.push({ ab: '', punkte: [] });
  const status = !l ? `${f.n} Punkte · bereit` : l.ende ? `Fertig ${zeitKurz(l.ende)} · gestartet ${zeitKurz(l.start)}` : `Läuft seit ${zeitKurz(l.start)} · ${f.k}/${f.n}`;
  let html = sitz.bearbeiten
    ? `<div class="gruppe" style="margin-bottom:14px"><div class="zeile"><input class="feld" id="wl-name" value="${esc(li.titel)}" placeholder="Name der Liste" autocomplete="off"></div></div>`
    : `<div class="w-l-status${l?.ende ? ' fertig' : ''}" style="--c:${li.farbe}"><div class="w-l-balken"><i style="width:${f.n ? (f.k / f.n) * 100 : 0}%"></i></div><span>${status}</span></div>`;
  for (const a of abschnitte) {
    if (a.ab) html += `<div class="unterlabel">${esc(a.ab)}</div>`;
    html += `<div class="gruppe" style="margin-bottom:16px">${a.punkte.map((p) => {
      const t = l?.haken?.[p.id];
      return sitz.bearbeiten
        ? `<div class="zeile"><span class="haupt">${esc(p.text)}</span><button class="w-x" data-weg="${esc(p.id)}" aria-label="Entfernen">${icon('x', 15, 2.6)}</button></div>`
        : `<button class="zeile w-punkt${t ? ' an' : ''}" data-punkt="${esc(p.id)}" style="--c:${li.farbe}"><span class="kreis${t ? ' an' : ''}">${icon('check', 14, 3.2)}</span><span class="haupt">${esc(p.text)}</span>${t ? `<span class="neben">${zeitKurz(t)}</span>` : ''}</button>`;
    }).join('')}${sitz.bearbeiten ? `<div class="zeile eingabe"><span class="kreis plus">${icon('plus', 13, 2.6)}</span><input class="feld" data-neu-ab="${esc(a.ab)}" placeholder="Punkt hinzufügen" enterkeyhint="done" autocomplete="off"></div>` : ''}</div>`;
  }
  if (sitz.bearbeiten) {
    html += `<div class="gruppe" style="margin-bottom:16px"><div class="zeile eingabe"><span class="kreis plus">${icon('plus', 13, 2.6)}</span><input class="feld" id="wl-abschnitt" placeholder="Neuer Abschnitt (z. B. Mitnehmen)" enterkeyhint="done" autocomplete="off"></div></div>
    <button class="loeschknopf" id="wl-loeschen">Liste löschen</button>`;
  } else {
    if (l) html += `<button class="textknopf" id="wl-neu" style="display:block;margin:0 auto 10px">Neu starten</button>`;
    const fertige = laeufe(li.id).filter((x) => x.ende && !x.abgebrochen).slice(0, 6);
    if (fertige.length) html += `<div class="unterlabel">Letzte Durchgänge</div><div class="gruppe">${fertige.map((x) => `<div class="zeile"><span class="haupt">${datumKurz(x.ende)}</span><span class="neben">${zeitKurz(x.start).slice(-5)}–${zeitKurz(x.ende).slice(-5)}</span></div>`).join('')}</div>`;
  }
  $('wl-inhalt').innerHTML = html;
}
function punkteSetzen(li, punkte, msg) {
  aendereOp('woche.json', { liste: 'listen', ids: [li.id], felder: { punkte } }, msg).catch(() => {});
  zeichneListe();
  render();
}

/* ---------- Start ---------- */
export function init(c) {
  ctx = c;
  $('wl-zu').innerHTML = icon('x', 18, 2.4);
  $('wb-zu').innerHTML = icon('x', 18, 2.4);
  $('wb-sichern').innerHTML = icon('check', 19, 2.8);
  const inh = $('woche-inhalt');
  inh.addEventListener('click', (e) => {
    if (Date.now() - sitz.nachZug < 400) return;
    const st = e.target.closest('[data-ziel]');
    if (st) { zielAendern(st.dataset.ziel, Number(st.dataset.r)); return; }
    const ra = e.target.closest('[data-rahmen]');
    if (ra) { rahmenBlatt(Number(ra.dataset.rahmen)); return; }
    const va = e.target.closest('[data-variante]');
    if (va) { if (va.dataset.variante !== wocheVariante()) heimUmschalten(); return; }
    const tw = e.target.closest('[data-tagwahl]');
    if (tw) { sitz.tag = Number(tw.dataset.tagwahl); haptik(); render(); return; }
    const l = e.target.closest('[data-liste]');
    if (l) { listeBlatt(l.dataset.liste); return; }
    if (e.target.closest('[data-heim]')) { heimUmschalten(); return; }
    if (e.target.closest('[data-neue-liste]')) { neueListe(); return; }
    const fr = e.target.closest('[data-frei]');
    if (fr) { const [a, b] = fr.dataset.frei.split('-').map(Number); blockBlatt(null, { tag: sitz.tag, von: hm(a), bis: hm(Math.min(b, a + 60)) }); return; }
    const b = e.target.closest('[data-block]');
    if (b) blockBlatt(b.dataset.block);
  });
  inh.addEventListener('pointerdown', zugStart);
  window.addEventListener('pointermove', zugBewegung);
  window.addEventListener('pointerup', zugEnde);
  window.addEventListener('pointercancel', zugEnde);
  // Solange ein Block gezogen wird, darf die Seite nicht scrollen
  document.addEventListener('touchmove', (e) => { if (zug?.aktiv) e.preventDefault(); }, { passive: false });
  inh.addEventListener('contextmenu', (e) => { if (e.target.closest('.w-blk')) e.preventDefault(); });
  $('wb-sichern').onclick = blockSichern;
  $('wb-inhalt').addEventListener('click', (e) => {
    const en = sitz.entwurf;
    if (en?.rahmen) {
      if (e.target.closest('[data-autoschlaf]')) { en.autoSchlaf = !en.autoSchlaf; zeichneRahmen(); }
      return;
    }
    const ch = e.target.closest('.w-chips .chip');
    if (ch) {
      const feld = ch.closest('[data-feld]').dataset.feld;
      let w = ch.dataset.w;
      if (feld === 'tag') w = Number(w);
      en[feld] = w;
      if (feld === 'art' && w === 'uni' && !en.typ) en.typ = 'VO';
      zeichneBlock();
      return;
    }
    if (e.target.closest('[data-fix]')) { en.gesperrt = !en.gesperrt; zeichneBlock(); return; }
    if (e.target.closest('#wb-loeschen')) {
      if (!confirm(`„${titel(en)}“ löschen?`)) return;
      aendereOp('woche.json', { liste: 'bloecke', ids: [en.id], felder: { geloescht: true, tag: 0 } }, 'Block gelöscht').catch(() => {});
      ctx.schliesse();
      render();
    }
  });
  $('wb-inhalt').addEventListener('input', (e) => {
    const rf = e.target.dataset.rf;
    if (rf && sitz.entwurf) { sitz.entwurf[rf] = e.target.value; return; }
    const f = e.target.dataset.f;
    if (f && sitz.entwurf) sitz.entwurf[f] = e.target.value;
  });
  $('wl-bearbeiten').onclick = () => {
    if (sitz.bearbeiten) {
      const li = listeVon(sitz.liste);
      const n = $('wl-name')?.value.trim();
      if (li && n && n !== li.titel) aendereOp('woche.json', { liste: 'listen', ids: [li.id], felder: { titel: n } }, 'Liste umbenannt').catch(() => {});
    }
    sitz.bearbeiten = !sitz.bearbeiten;
    zeichneListe();
    render();
  };
  $('wl-inhalt').addEventListener('click', (e) => {
    const li = listeVon(sitz.liste);
    if (!li) return;
    const p = e.target.closest('[data-punkt]');
    if (p) { abhaken(li.id, p.dataset.punkt); return; }
    const w = e.target.closest('[data-weg]');
    if (w) { punkteSetzen(li, li.punkte.filter((x) => x.id !== w.dataset.weg), 'Punkt entfernt'); return; }
    if (e.target.closest('#wl-neu')) { neuStarten(li.id); return; }
    if (e.target.closest('#wl-loeschen')) {
      if (!confirm(`„${li.titel}“ löschen?`)) return;
      aendereOp('woche.json', { liste: 'listen', ids: [li.id], felder: { punkte: [], geloescht: true } }, 'Liste gelöscht').catch(() => {});
      ctx.schliesse();
      render();
    }
  });
  $('wl-inhalt').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const li = listeVon(sitz.liste);
    const t = e.target.value.trim();
    if (!li || !t) return;
    e.preventDefault();
    if (e.target.id === 'wl-abschnitt') {
      punkteSetzen(li, [...li.punkte, { id: uid('p'), text: 'Erster Punkt', ab: t }], 'Abschnitt hinzugefügt');
    } else if ('neuAb' in e.target.dataset) {
      const ab = e.target.dataset.neuAb;
      const pos = li.punkte.map((x) => x.ab || '').lastIndexOf(ab);
      const neu = [...li.punkte];
      neu.splice(pos < 0 ? neu.length : pos + 1, 0, { id: uid('p'), text: t, ab });
      punkteSetzen(li, neu, 'Punkt hinzugefügt');
      setTimeout(() => document.querySelector(`#wl-inhalt [data-neu-ab="${CSS.escape(ab)}"]`)?.focus(), 30);
    }
  });
}
export function neueListe() {
  const li = { id: uid('cl'), titel: 'Neue Liste', farbe: '#30b0c7', punkte: [] };
  aendereOp('woche.json', { liste: 'listen', neu: li }, 'Checkliste angelegt').catch(() => {});
  render();
  listeBlatt(li.id, true);
  setTimeout(() => { const n = $('wl-name'); n?.focus(); n?.select(); }, 350);
}
export function neuerBlock() {
  const fr = luecken(bloeckeAm(sitz.tag), sitz.tag)[0];
  blockBlatt(null, fr ? { tag: sitz.tag, von: hm(fr[0]), bis: hm(Math.min(fr[1], fr[0] + 60)) } : { tag: sitz.tag, von: '18:00', bis: '19:00' });
}
