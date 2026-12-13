// Tab „Woche“: Wochenplan aus woche.json, Heute-Zeitleiste und Checklisten mit Uhrzeit-Protokoll.
import { F, aendereOp } from './shared/core.js';
import { modulFarbe, module, offene, ueberfaellig, kwVon, badgeHtml, metaText } from './shared/tasks.js';
import { icon } from './shared/icons.js';
import { toast } from './shared/app.js';
import { haptik } from './shared/bewegung.js';
import { esc, uid, isoZeit, isoDate, pad, WT, WT_LANG, kwKey, addDays, montag } from './shared/util.js';

const $ = (id) => document.getElementById(id);
const D = () => F['woche.json'] || {};
const min = (t) => { const [h, m] = (t || '0:0').split(':').map(Number); return h * 60 + m; };
const hm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const dauer = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
const tagVon = (d) => d.getDay() || 7;
const TYP = { VO: 'Vorlesung', 'ZÜ': 'Zentralübung', 'TÜ': 'Tutorübung' };
const ART = {
  essen: { farbe: '#a1a1a6', ic: 'besteck' },
  gym: { farbe: '#ff375f', ic: 'herz' },
  lernen: { farbe: '#5e5ce6', ic: 'buch' },
  puffer: { farbe: '#64d2ff', ic: 'uhr' },
  heim: { farbe: '#bf5af2', ic: 'haus' },
};
const farbe = (b) => (b.modul ? modulFarbe(b.modul) : ART[b.art]?.farbe || '#8e8e93');
const farbe2 = (b) => (b.modul2 ? modulFarbe(b.modul2) : farbe(b));
const stil = (b) => `--c:${farbe(b)};--c2:${farbe2(b)}`;
const klasse = (b) => ` art-${b.art}${b.flex ? ' flex' : ''}`;
const titel = (b) => (b.art === 'uni' ? `${b.modul} ${TYP[b.typ] || b.typ}` : b.titel || '');
const kurz = (b) => (b.modul ? (b.modul2 ? `${b.modul}·${b.modul2}` : b.modul) : (b.titel || '').split('-')[0]);
const eigen = (b) => b.art !== 'uni';

let ctx = null;
const sitz = { ansicht: 'heute', liste: null, bearbeiten: false, block: null };

/* ---------- Woche: Heimfahrt und Blöcke ---------- */
const wocheEintrag = (d = new Date()) => (D().wochen || []).find((w) => w.id === kwKey(d));
const heimDiese = (d = new Date()) => !!wocheEintrag(d)?.heim;
function bloeckeAm(tag, d = new Date()) {
  const heim = heimDiese(d);
  return (D().bloecke || [])
    .filter((b) => b.tag === tag && (!b.nur || (b.nur === 'heim' ? heim : !heim)))
    .sort((a, b) => min(a.von) - min(b.von));
}
const daheim = (tag, d = new Date()) => heimDiese(d) && tag === 5;

function heimUmschalten() {
  const id = kwKey(new Date());
  const w = wocheEintrag();
  const an = !w?.heim;
  if (w) aendereOp('woche.json', { liste: 'wochen', ids: [id], felder: { heim: an } }, 'Heimfahrt geändert').catch(() => {});
  else aendereOp('woche.json', { liste: 'wochen', neu: { id, heim: an } }, 'Heimfahrt geändert').catch(() => {});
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

/* ---------- Heute ---------- */
function zeileHtml(b, jetztM, istHeute, tag) {
  const von = min(b.von); const bis = min(b.bis);
  const vorbei = istHeute && jetztM >= bis;
  const laeuft = istHeute && jetztM >= von && jetztM < bis;
  let neben = '';
  if (laeuft) neben = `<span class="w-status jetzt">noch ${dauer(bis - jetztM)}</span>`;
  else if (istHeute && !vorbei && von - jetztM <= 90) neben = `<span class="w-status">in ${dauer(von - jetztM)}</span>`;
  const li = b.liste && listeVon(b.liste);
  let liHtml = '';
  if (li && !daheim(tag)) {
    const f = fortschritt(b.liste);
    const fertig = f.lauf?.ende;
    liHtml = `<button class="w-liste${fertig ? ' fertig' : ''}" data-liste="${esc(li.id)}" style="--c:${li.farbe}">${icon(fertig ? 'check' : 'liste', 15, 2.4)}<span>${esc(li.titel)}</span><b>${fertig ? `fertig ${zeitKurz(f.lauf.ende)}` : `${f.k}/${f.n}`}</b></button>`;
  }
  if (b.art === 'essen') return `<div class="w-essen${vorbei ? ' vorbei' : ''}" data-block="${esc(b.id)}"><span>${b.von}</span>${icon('besteck', 13, 2.2)}<span>Mittagessen</span></div>`;
  let offenHtml = '';
  if (b.offen && !vorbei) {
    const o = offenDieseWoche();
    offenHtml = o.length
      ? `<div class="w-offen">${o.slice(0, 4).map((a) => { const t = a.modul && a.titel.startsWith(`${a.modul} `) ? a.titel.slice(a.modul.length + 1) : a.titel; const m = metaText(a); return `<span>${a.modul ? badgeHtml(a.modul) : ''}${esc(t)}${m ? `<small>${esc(m)}</small>` : ''}</span>`; }).join('')}${o.length > 4 ? `<span class="mehr">+ ${o.length - 4} weitere</span>` : ''}</div>`
      : '<div class="w-offen"><span class="mehr">Alles erledigt</span></div>';
  }
  return `<div class="w-zeile${klasse(b)}${vorbei ? ' vorbei' : ''}${laeuft ? ' laeuft' : ''}" data-block="${esc(b.id)}" style="${stil(b)}">
    <div class="w-zeit"><b>${b.von}</b><span>${b.art === 'heim' ? '' : b.bis}</span></div>
    <div class="w-strich"></div>
    <div class="w-text"><b>${esc(titel(b))}</b>${b.ort || b.flex ? `<span>${[b.flex ? 'flexibel' : '', b.ort || ''].filter(Boolean).map(esc).join(' · ')}</span>` : ''}${offenHtml}${liHtml}</div>${neben}</div>`;
}
function heuteHtml() {
  const jetzt = new Date();
  let tag = tagVon(jetzt);
  let d = jetzt;
  let istHeute = true;
  let kopf = 'Heute';
  // Abends nach dem letzten Termin und am Wochenende: der nächste Unitag
  const heuteBl = tag <= 5 ? bloeckeAm(tag) : [];
  const jetztM = jetzt.getHours() * 60 + jetzt.getMinutes();
  if (tag > 5 || !heuteBl.length || (jetztM >= Math.max(...heuteBl.map((b) => min(b.bis))) && jetzt.getHours() >= 18)) {
    istHeute = false;
    d = addDays(jetzt, 1);
    while (tagVon(d) > 5) d = addDays(d, 1);
    tag = tagVon(d);
    kopf = d.toDateString() === addDays(jetzt, 1).toDateString() ? 'Morgen' : 'Nächste Woche';
  }
  const bl = bloeckeAm(tag, d);
  if (!bl.length) return '';
  let html = `<div class="gruppe-titel"><span>${kopf} · ${WT_LANG[d.getDay()]}</span><span class="zahl">${daheim(tag, d) ? 'daheim' : `${bl.filter((b) => b.art === 'uni').length} Termine`}</span></div>`;
  let rows = '';
  let ende = null;
  for (const b of bl) {
    if (ende !== null && b.art !== 'essen' && min(b.von) - ende >= 45) rows += `<div class="w-luecke">frei · ${dauer(min(b.von) - ende)}</div>`;
    rows += zeileHtml(b, jetztM, istHeute, tag);
    ende = Math.max(ende ?? 0, min(b.bis));
  }
  html += `<div class="gruppe w-zeitleiste${daheim(tag, d) ? ' w-daheim' : ''}">${rows}</div>`;
  return html;
}

/* ---------- Woche als Raster ---------- */
const START = 8 * 60; const ENDE = 22 * 60; const PX = 0.62;
function rasterHtml() {
  const jetzt = new Date();
  const tagH = tagVon(jetzt);
  const jetztM = jetzt.getHours() * 60 + jetzt.getMinutes();
  // Am Wochenende zeigt das Raster schon die kommende Woche
  const basis = tagH > 5 ? addDays(montag(jetzt), 7) : jetzt;
  const mo = montag(basis);
  const h = (ENDE - START) * PX;
  let achse = '';
  for (let m = START; m <= ENDE; m += 120) achse += `<span style="top:${(m - START) * PX}px">${m / 60}</span>`;
  let spalten = '';
  for (let t = 1; t <= 5; t++) {
    const bl = bloeckeAm(t, basis);
    const zu = daheim(t, basis);
    const kloetze = bl.map((b) => {
      const von = Math.max(min(b.von), START); const bis = Math.min(min(b.bis), ENDE);
      const hoehe = (bis - von) * PX;
      const klein = hoehe < 30;
      if (b.art === 'essen') return `<button class="w-klotz art-essen" data-block="${esc(b.id)}" style="top:${(von - START) * PX}px;height:${hoehe}px">${icon('besteck', 10, 2.2)}</button>`;
      return `<button class="w-klotz${klasse(b)}${klein ? ' klein' : ''}" data-block="${esc(b.id)}" style="top:${(von - START) * PX}px;height:${hoehe - 2}px;${stil(b)}"><b>${esc(kurz(b))}</b>${!klein && (b.typ || (b.art === 'lernen' && b.modul)) ? `<span>${esc(b.typ || 'selbst')}</span>` : ''}</button>`;
    }).join('');
    const linie = t === tagH && jetztM > START && jetztM < ENDE ? `<i class="w-jetzt" style="top:${(jetztM - START) * PX}px"></i>` : '';
    const dt = addDays(mo, t - 1);
    spalten += `<div class="w-spalte${t === tagH ? ' heute' : ''}${zu ? ' zu' : ''}"><div class="w-kopf">${WT[t % 7]}<span>${dt.getDate()}.</span></div><div class="w-flaeche" style="height:${h}px">${kloetze}${linie}</div></div>`;
  }
  return `<div class="w-raster" style="--std:${60 * PX}px"><div class="w-achse" style="height:${h}px">${achse}</div>${spalten}</div>
  <div class="w-legende"><span><i class="l-uni"></i>Uni</span><span><i class="l-lernen"></i>Selbst lernen</span><span><i class="l-flex"></i>flexibel</span></div>`;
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
function heimHtml() {
  const t = tagVon(new Date());
  if (t > 4) return '';
  const an = heimDiese();
  return `<div class="gruppe"><button class="zeile w-heim" data-heim><span class="w-li-ic" style="--c:${ART.heim.farbe}">${icon('haus', 17, 2.3)}</span><span class="haupt">Diese Woche heimfahren<small>${an ? 'Donnerstag ab 17:30, Freitag daheim' : 'Donnerstag nach der Uni'}</small></span><span class="schalter${an ? ' an' : ''}"></span></button></div>`;
}

/* ---------- Render ---------- */
export function render() {
  const el = $('woche-inhalt');
  if (!el) return;
  if (!(D().bloecke || []).length) {
    el.innerHTML = `<div class="gruppe"><div class="leer"><span class="leer-ic" style="--lc:#bf5af2">${icon('kalender', 28, 2.2)}</span><b>Noch kein Wochenplan</b><span>Lege woche.json im Datenrepo an.</span></div></div>`;
    return;
  }
  document.querySelectorAll('#woche-seg button').forEach((b) => b.classList.toggle('an', b.dataset.v === sitz.ansicht));
  $('woche-seg').style.setProperty('--i', sitz.ansicht === 'heute' ? 0 : 1);
  el.innerHTML = sitz.ansicht === 'heute'
    ? heuteHtml() + heimHtml() + listenHtml()
    : rasterHtml() + heimHtml();
}

/* ---------- Blatt: Block ---------- */
function blockBlatt(id) {
  const b = (D().bloecke || []).find((x) => x.id === id);
  if (!b) return;
  sitz.block = id;
  const li = listen();
  $('wb-titel').textContent = titel(b);
  $('wb-inhalt').innerHTML = `<div class="w-b-kopf" style="--c:${farbe(b)}"><span class="w-pille">${esc(b.art === 'uni' ? b.modul : ART[b.art] ? b.titel : '')}</span><div><b>${WT_LANG[b.tag % 7]} · ${b.von}${b.art === 'heim' ? '' : `–${b.bis}`}</b>${b.ort ? `<span>${esc(b.ort)}</span>` : ''}${b.art === 'uni' && module()[b.modul] ? `<span>${esc(module()[b.modul].name)}</span>` : ''}</div></div>
  ${eigen(b) ? `<div class="unterlabel">Zeit</div><div class="gruppe" style="margin-bottom:16px"><div class="zeile"><span class="haupt">Beginn</span><input type="time" class="datumfeld" id="wb-von" value="${b.von}"></div>${b.art === 'heim' ? '' : `<div class="zeile"><span class="haupt">Ende</span><input type="time" class="datumfeld" id="wb-bis" value="${b.bis}"></div>`}</div>
  <div class="unterlabel">Checkliste</div><div class="chips" id="wb-listen" style="margin-bottom:8px"><button class="chip${!b.liste ? ' an' : ''}" data-l="">Keine</button>${li.map((l) => `<button class="chip${b.liste === l.id ? ' an' : ''}" data-l="${esc(l.id)}" style="--c:${l.farbe}">${esc(l.titel)}</button>`).join('')}</div>` : '<p class="w-hinweis">Uni-Termine stammen aus dem Stundenplan und lassen sich hier nicht verschieben.</p>'}`;
  $('wb-sichern').style.visibility = eigen(b) ? '' : 'hidden';
  ctx.oeffne('blatt-wblock');
}
function blockSichern() {
  const b = (D().bloecke || []).find((x) => x.id === sitz.block);
  if (!b) return;
  const von = $('wb-von')?.value || b.von;
  const bis = $('wb-bis')?.value || (b.art === 'heim' ? hm(min(von) + 30) : b.bis);
  if (min(bis) <= min(von)) { toast('Ende liegt vor dem Beginn'); return; }
  const l = document.querySelector('#wb-listen .chip.an')?.dataset.l ?? b.liste ?? '';
  const felder = { von, bis };
  const weg = [];
  if (l) felder.liste = l; else weg.push('liste');
  aendereOp('woche.json', { liste: 'bloecke', ids: [b.id], felder, weg }, 'Wochenplan geändert').catch(() => {});
  ctx.schliesse();
  render();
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
  $('woche-seg').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    sitz.ansicht = b.dataset.v;
    try { localStorage.setItem('np-woche', sitz.ansicht); } catch { /* egal */ }
    render();
  });
  try { sitz.ansicht = localStorage.getItem('np-woche') || 'heute'; } catch { /* egal */ }
  $('woche-inhalt').addEventListener('click', (e) => {
    const l = e.target.closest('[data-liste]');
    if (l) { listeBlatt(l.dataset.liste); return; }
    if (e.target.closest('[data-heim]')) { heimUmschalten(); return; }
    if (e.target.closest('[data-neue-liste]')) { neueListe(); return; }
    const b = e.target.closest('[data-block]');
    if (b) blockBlatt(b.dataset.block);
  });
  $('wb-sichern').onclick = blockSichern;
  $('wb-inhalt').addEventListener('click', (e) => {
    const c = e.target.closest('#wb-listen .chip');
    if (!c) return;
    document.querySelectorAll('#wb-listen .chip').forEach((x) => x.classList.toggle('an', x === c));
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
