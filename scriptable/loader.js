// Alltag-Widgets
// Dieses Skript einmal in Scriptable einfügen und „Alltag“ nennen.
// Den eigentlichen Code lädt es von GitHub, Änderungen kommen dadurch von selbst.
const BASIS = 'https://raw.githubusercontent.com/xtobi06-code/code-np/main/';
const fm = FileManager.local();
const datei = fm.joinPath(fm.libraryDirectory(), 'alltag-widgets.js');
const alter = fm.fileExists(datei) ? (Date.now() - fm.modificationDate(datei).getTime()) / 60000 : Infinity;
let code = null;
if (config.runsInApp || alter > 20) {
  try {
    const r = new Request(BASIS + 'scriptable/alltag.js?t=' + Date.now());
    r.timeoutInterval = 10;
    const t = await r.loadString();
    if (r.response.statusCode === 200 && t.includes('ALLTAG-WIDGETS')) {
      code = t;
      fm.writeString(datei, t);
    }
  } catch (e) { /* offline: gespeicherte Version nehmen */ }
}
if (!code && fm.fileExists(datei)) code = fm.readString(datei);
if (!code) {
  const w = new ListWidget();
  w.addText('Alltag: Keine Verbindung. Später erneut versuchen.');
  Script.setWidget(w);
  if (config.runsInApp) await w.presentSmall();
  Script.complete();
} else {
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  await new AsyncFunction('BASIS', code)(BASIS);
}
