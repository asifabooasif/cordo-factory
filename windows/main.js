/* ============================================================================
   Lanka Factory ERP — Windows desktop application (Electron)
   · The whole system is inside the app (folder app/), served privately on
     http://localhost:51735 — works with no internet in "This computer" mode;
     cloud mode syncs when online. (Set APP_URL / app-url.json to load a
     website instead.)
   · Real menus: File (companies, backup, restore, print), Edit, View, Go,
     Entries (new invoice, receipt, bill, voucher, journal, job, production,
     wage run — with F-key shortcuts), Help.
   · Window size/position remembered, single instance, tray, Windows
     notifications, start with Windows, daily automatic backup of the open
     company to Documents\LankaFactoryERP\backups\<company>\ (last 60 kept).
   · Local SQLite copy of the books (store.js) as before.
   ============================================================================ */
const { app, BrowserWindow, shell, Menu, ipcMain, dialog, Tray, Notification, nativeImage, screen } = require('electron');
const fs = require('fs'), path = require('path'), http = require('http');
const PORT = 51735, LOCAL = `http://localhost:${PORT}`;
let URL_ = process.env.APP_URL || '';
try { URL_ = URL_ || JSON.parse(fs.readFileSync(path.join(__dirname, 'app-url.json'), 'utf8')).url || ''; } catch (e) { }
const APPDIR = path.join(__dirname, 'app'), BUNDLED = !URL_ && fs.existsSync(path.join(APPDIR, 'index.html'));
const START = BUNDLED ? LOCAL + '/index.html' : URL_;
if (!app.requestSingleInstanceLock()) app.quit();
const originOf = u => { try { return new URL(u).origin; } catch (e) { return ''; } };
const isOurs = u => { const o = originOf(u); return !!o && (o === originOf(START) || o === LOCAL); };
const authHost = u => { try { return /(^|\.)(google\.com|googleapis\.com|firebaseapp\.com|gstatic\.com|googleusercontent\.com)$/.test(new URL(u).hostname); } catch (e) { return false; } };
app.setAppUserModelId('lk.lankaslipper.erp.desktop');

/* ---------- private web server for the bundled app ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.md': 'text/plain; charset=utf-8' };
function serve() {
  return new Promise(res => {
    if (!BUNDLED) return res();
    const srv = http.createServer((req, rsp) => {
      /* only this computer, only GET, never outside the app folder (also blocks DNS-rebinding) */
      if (!/^(localhost|127\.0\.0\.1):\d+$/.test(req.headers.host || '') || !['GET', 'HEAD'].includes(req.method)) { rsp.writeHead(403); return rsp.end(); }
      let p; try { p = decodeURIComponent((req.url || '/').split('?')[0]); } catch (e) { rsp.writeHead(400); return rsp.end(); } if (p === '/') p = '/index.html';
      const f = path.normalize(path.join(APPDIR, p));
      if (f !== APPDIR && !f.startsWith(APPDIR + path.sep)) { rsp.writeHead(403); return rsp.end(); }
      fs.readFile(f, (err, buf) => { if (err) { rsp.writeHead(404); return rsp.end('Not found'); } rsp.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin-allow-popups' }); rsp.end(buf); });
    });
    srv.on('error', e => { dialog.showErrorBox('CORDO', 'Port ' + PORT + ' is in use by another program, so the app cannot start.\n\n' + e.message); app.quit(); });
    srv.listen(PORT, '127.0.0.1', res);
  });
}

/* ---------- settings files ---------- */
const jfile = n => path.join(app.getPath('userData'), n);
const readJ = (n, d) => { try { return Object.assign({}, d, JSON.parse(fs.readFileSync(jfile(n), 'utf8'))); } catch (e) { return Object.assign({}, d); } };
const writeJ = (n, o) => { try { fs.writeFileSync(jfile(n), JSON.stringify(o)); } catch (e) { } };
const winCfg = () => readJ('win-settings.json', { tray: true, autostart: false });
const dataDir = () => readJ('local-db.json', {}).dir || path.join(app.getPath('documents'), 'LankaFactoryERP');
let mainWin = null, tray = null, quitting = false, updateReady = false, badgeCount = 0;
const hiddenStart = process.argv.includes('--hidden');
const iconFile = () => path.join(__dirname, 'build', 'icon.png');
const send = (c, a) => { if (mainWin) { showWin(); mainWin.webContents.send('desk:cmd', c, a); } };
function showWin() { if (!mainWin) return; if (mainWin.isMinimized()) mainWin.restore(); mainWin.show(); mainWin.focus(); }

/* ---------- tray ---------- */
function refreshTray() {
  if (!tray) return; const c = winCfg();
  tray.setToolTip('CORDO' + (badgeCount ? ' - ' + badgeCount + ' notification' + (badgeCount === 1 ? '' : 's') : ''));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open CORDO', click: showWin }, { label: 'New sales invoice', click: () => send('invoice') }, { label: 'Daily production', click: () => send('production') }, { type: 'separator' },
    { label: 'Start with Windows', type: 'checkbox', checked: !!c.autostart, click: i => applyCfg({ autostart: i.checked }) },
    { label: 'Keep running in the tray', type: 'checkbox', checked: c.tray !== false, click: i => applyCfg({ tray: i.checked }) },
    { type: 'separator' }, { label: 'Quit', click: () => { quitting = true; app.quit(); } }]));
}
function buildTray() { if (tray) return; try { tray = new Tray(nativeImage.createFromPath(iconFile()).resize({ width: 16, height: 16 })); } catch (e) { tray = null; return; } tray.on('click', showWin); refreshTray(); }
function applyCfg(p) {
  const c = Object.assign(winCfg(), p); writeJ('win-settings.json', c);
  if ('autostart' in p) { try { app.setLoginItemSettings({ openAtLogin: !!c.autostart, args: ['--hidden'] }); } catch (e) { } }
  if (c.tray !== false) buildTray(); else if (tray) { tray.destroy(); tray = null; }
  refreshTray(); buildMenu(); return c;
}
app.on('before-quit', () => { quitting = true; });

/* ---------- application menu ---------- */
function buildMenu() {
  const go = (label, route, acc) => ({ label, accelerator: acc, click: () => send('go:' + route) });
  const cmd = (label, c, acc) => ({ label, accelerator: acc, click: () => send(c) });
  const c = winCfg();
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: '&File', submenu: [cmd('New company…', 'newCompany', 'CmdOrCtrl+Shift+N'), cmd('Switch company…', 'switchCompany', 'CmdOrCtrl+Shift+O'), go('Company manager', 'companies'), go('Company details & settings', 'settings'), { type: 'separator' },
      cmd('Back up now', 'backup', 'CmdOrCtrl+B'), { label: 'Restore from backup file…', click: restoreFile }, { label: 'Open backups folder', click: () => { const d = path.join(dataDir(), 'backups'); fs.mkdirSync(d, { recursive: true }); shell.openPath(d); } }, { type: 'separator' },
      { label: 'Print…', accelerator: 'CmdOrCtrl+P', click: () => mainWin && mainWin.webContents.print() }, { label: 'Save page as PDF…', click: savePdf }, { type: 'separator' },
      { label: 'Start with Windows', type: 'checkbox', checked: !!c.autostart, click: i => applyCfg({ autostart: i.checked }) }, { label: 'Keep running in the tray', type: 'checkbox', checked: c.tray !== false, click: i => applyCfg({ tray: i.checked }) }, { type: 'separator' },
      cmd('Sign out', 'signOut'), { label: 'Exit', accelerator: 'Alt+F4', click: () => { quitting = true; app.quit(); } }] },
    { label: '&Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, { type: 'separator' }, cmd('Find anything…', 'search', 'CmdOrCtrl+K')] },
    { label: '&Entries', submenu: [cmd('Sales invoice', 'invoice', 'F4'), cmd('Customer receipt', 'receipt', 'F5'), cmd('Supplier bill', 'bill', 'F8'), cmd('Supplier payment', 'payment', 'F9'), cmd('Payment / expense voucher', 'voucher', 'F6'), cmd('Journal entry', 'journal', 'F7'), { type: 'separator' }, cmd('New job', 'job', 'CmdOrCtrl+J'), cmd('Daily production', 'production', 'F3'), cmd('Wage run', 'wagerun', 'CmdOrCtrl+W')] },
    { label: '&Go', submenu: [go('Dashboard', 'dashboard', 'CmdOrCtrl+1'), go('Sales invoices', 'invoices', 'CmdOrCtrl+2'), go('Supplier bills', 'bills', 'CmdOrCtrl+3'), go('Stock', 'stock', 'CmdOrCtrl+4'), go('Jobs', 'jobs', 'CmdOrCtrl+5'), go('Daily production', 'prodlog', 'CmdOrCtrl+6'), go('Payroll', 'payroll', 'CmdOrCtrl+7'), go('Cheque desk', 'cheques', 'CmdOrCtrl+8'), go('Ledgers', 'ledgers', 'CmdOrCtrl+9'), go('Reports', 'reports', 'CmdOrCtrl+0'), { type: 'separator' }, go('Fixed & recurring costs', 'recurring'), go('Books check', 'health'), go('Pictures & Google Drive', 'pictures')] },
    { label: '&View', submenu: [{ role: 'reload', accelerator: 'CmdOrCtrl+R' }, { role: 'togglefullscreen' }, { type: 'separator' }, { role: 'zoomIn', accelerator: 'CmdOrCtrl+=' }, { role: 'zoomOut' }, { role: 'resetZoom' }].concat(app.isPackaged ? [] : [{ type: 'separator' }, { role: 'toggleDevTools', accelerator: 'CmdOrCtrl+Shift+I' }]) },
    { label: '&Help', submenu: [go('User guide', 'guide', 'F1'), { label: 'Keyboard shortcuts', accelerator: 'CmdOrCtrl+/', click: () => send('keys') }, { label: 'Open data folder', click: () => { fs.mkdirSync(dataDir(), { recursive: true }); shell.openPath(dataDir()); } }, { type: 'separator' }, { label: 'Check for updates…', click: () => checkUpdates(true) }, { label: 'Repair (clear cache and reload)', click: () => repair() }, { type: 'separator' }, { label: 'About', click: () => dialog.showMessageBox(mainWin, { type: 'info', title: 'CORDO', message: 'CORDO — Factory ERP', detail: 'Version ' + app.getVersion() + '\n' + (BUNDLED ? 'Built-in app (works offline)' : 'Website: ' + URL_) + '\nData folder: ' + dataDir() }) }] }
  ]));
}
async function restoreFile() {
  const r = await dialog.showOpenDialog(mainWin, { title: 'Choose a backup file', filters: [{ name: 'Backup', extensions: ['json'] }], properties: ['openFile'], defaultPath: path.join(dataDir(), 'backups') });
  if (r.canceled || !r.filePaths[0]) return; send('restore', fs.readFileSync(r.filePaths[0], 'utf8'));
}
async function savePdf() {
  const w = BrowserWindow.getFocusedWindow() || mainWin; const r = await dialog.showSaveDialog(w, { title: 'Save as PDF', defaultPath: path.join(app.getPath('documents'), 'document.pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return; const pdf = await w.webContents.printToPDF({ printBackground: true, pageSize: 'A4' }); fs.writeFileSync(r.filePath, pdf); shell.openPath(r.filePath);
}

/* ---------- main window ---------- */
function create() {
  const st = readJ('window.json', { width: 1440, height: 880, max: true }), area = screen.getPrimaryDisplay().workArea;
  const ok = st.x != null && st.x < area.x + area.width - 100 && st.y < area.y + area.height - 100;
  const win = new BrowserWindow({ width: st.width, height: st.height, x: ok ? st.x : undefined, y: ok ? st.y : undefined, minWidth: 980, minHeight: 620, show: false, backgroundColor: '#1f1147', title: 'CORDO', icon: iconFile(), webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false, devTools: !app.isPackaged, preload: path.join(__dirname, 'preload.js') } });
  mainWin = win;
  win.once('ready-to-show', () => { if (!hiddenStart) { if (st.max) win.maximize(); win.show(); } });
  const save = () => { if (win.isDestroyed()) return; const b = win.getNormalBounds(); writeJ('window.json', { x: b.x, y: b.y, width: b.width, height: b.height, max: win.isMaximized() }); };
  win.on('resize', save); win.on('move', save);
  win.on('focus', () => { try { win.flashFrame(false); } catch (e) { } });
  win.on('close', e => { save(); if (updateReady) quitting = true; /* a waiting update installs when the window is closed, not only on Exit */ const c = winCfg(); if (!quitting && c.tray !== false && tray) { e.preventDefault(); win.hide(); if (!c.notedTray) { try { new Notification({ title: 'CORDO is still running', body: 'It stays in the system tray so alerts can reach you. Right-click the tray icon to quit.' }).show(); } catch (x) { } writeJ('win-settings.json', Object.assign(c, { notedTray: true })); } } });
  /* Google refuses sign-in from browsers that call themselves Electron */
  win.webContents.setUserAgent(win.webContents.getUserAgent().replace(/\s?Electron\/\S+/i, '').replace(/\s?lanka-\S+\/\S+/i, ''));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!url || url === 'about:blank') return { action: 'allow', overrideBrowserWindowOptions: { width: 980, height: 1100, title: 'Print preview', webPreferences: { contextIsolation: true, sandbox: true } } };
    if (authHost(url) || isOurs(url)) return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 700, parent: win } };
    openOut(url); return { action: 'deny' };
  });
  /* the main window never leaves CORDO: other pages open in the normal browser */
  win.webContents.on('will-navigate', (e, url) => { if (isOurs(url) || authHost(url)) return; e.preventDefault(); openOut(url); });
  win.webContents.on('will-attach-webview', e => e.preventDefault());
  /* self-recovery: a crashed or frozen screen reloads instead of leaving a dead window */
  win.webContents.on('render-process-gone', (e, d) => { if (d && d.reason === 'clean-exit') return; setTimeout(() => { if (!win.isDestroyed()) win.loadURL(START); }, 800); });
  win.on('unresponsive', () => { dialog.showMessageBox(win, { type: 'warning', buttons: ['Wait', 'Reload'], defaultId: 0, cancelId: 0, title: 'CORDO is not responding', message: 'The screen is not responding.', detail: 'Saved entries are safe. Reload the screen?' }).then(r => { if (r.response === 1 && !win.isDestroyed()) win.reload(); }).catch(() => { }); });
  win.webContents.on('did-fail-load', (e, code, d, u, main) => { if (main && code !== -3) win.loadFile(path.join(__dirname, 'offline.html'), { query: { url: START } }); });
  if (!START) win.loadFile(path.join(__dirname, 'offline.html'), { query: { url: '' } }); else win.loadURL(START);
  return win;
}
app.whenReady().then(async () => { await serve(); buildMenu(); if (winCfg().tray !== false) buildTray(); create(); app.on('second-instance', showWin); app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) create(); });
  /* automatic updates from GitHub Releases: check at start and every 4 hours, download in the background,
     then ask "Restart now / Later" (Later = installs when the app is closed) */
  /* a new app version starts clean: no old cached copies */
  try { const vf = jfile('last-version.json'), last = readJ('last-version.json', {}).v; if (last !== app.getVersion()) { const { session } = require('electron'); await session.defaultSession.clearCache(); await session.defaultSession.clearStorageData({ storages: ['serviceworkers', 'cachestorage'] }); writeJ('last-version.json', { v: app.getVersion() }); } } catch (e) { }
  try {
    const { autoUpdater } = require('electron-updater'); updater = autoUpdater;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('update-not-available', () => { if (manualCheck) { manualCheck = false; dialog.showMessageBox(mainWin, { type: 'info', title: 'CORDO', message: 'CORDO is up to date', detail: 'Version ' + app.getVersion() }).catch(() => { }); } });
    autoUpdater.on('update-available', i => { if (manualCheck) { manualCheck = false; dialog.showMessageBox(mainWin, { type: 'info', title: 'CORDO', message: 'Downloading CORDO ' + i.version + '…', detail: 'You will be asked to restart when it is ready.' }).catch(() => { }); } });
    autoUpdater.on('error', er => { if (manualCheck) { manualCheck = false; dialog.showMessageBox(mainWin, { type: 'warning', title: 'CORDO', message: 'Could not check for updates', detail: String(er && er.message || er).slice(0, 300) + '\n\nCheck the internet connection and try again.' }).catch(() => { }); } });
    autoUpdater.on('update-downloaded', info => { updateReady = true;
      const w = BrowserWindow.getAllWindows()[0];
      dialog.showMessageBox(w, { type: 'info', buttons: ['Restart now', 'Later'], defaultId: 0, cancelId: 1, title: 'Update ready',
        message: 'CORDO ' + info.version + ' is ready.', detail: 'Restart now to use the new version (your data is kept). "Later" installs it when you close the app.' })
        .then(r => { if (r.response === 0) { quitting = true; autoUpdater.quitAndInstall(); } }).catch(() => { });
    });
    checkUpdates(false); setInterval(() => checkUpdates(false), 3600 * 1000);
  } catch (e) { } });
app.on('window-all-closed', () => app.quit());
let updater = null, manualCheck = false;
function checkUpdates(manual) { if (!updater) { if (manual) dialog.showMessageBox(mainWin, { type: 'info', title: 'CORDO', message: 'Updates are not available in this copy', detail: 'Install CORDO from the Setup file to get automatic updates.' }).catch(() => { }); return; } manualCheck = !!manual; updater.checkForUpdates().catch(() => { }); }
async function repair() { const r = await dialog.showMessageBox(mainWin, { type: 'question', buttons: ['Repair', 'Cancel'], defaultId: 0, cancelId: 1, title: 'Repair CORDO', message: 'Clear the cached copy and reload?', detail: 'Your saved entries are kept (they are in the cloud and in the local database). Use this if screens behave strangely.' }); if (r.response !== 0) return; try { const { session } = require('electron'); await session.defaultSession.clearCache(); await session.defaultSession.clearStorageData({ storages: ['serviceworkers', 'cachestorage'] }); } catch (e) { } if (mainWin) mainWin.loadURL(START); }
ipcMain.handle('desk:update', e => { if (!trusted(e)) throw new Error('Not allowed'); checkUpdates(true); return true; });
/* only web links, mail and phone/WhatsApp leave the app — never file:, smb: or program links */
const openOut = u => { try { const p = new URL(u).protocol; if (['https:', 'http:', 'mailto:', 'tel:', 'whatsapp:'].includes(p)) shell.openExternal(u); } catch (e) { } };
const trusted = e => { try { return isOurs(e.senderFrame.url); } catch (x) { return false; } };

/* ---------- desktop bridge: backups ---------- */
ipcMain.handle('desk:backup', (e, p) => {
  if (!trusted(e)) throw new Error('Not allowed');
  const safe = s => String(s || 'company').replace(/[^\w .-]/g, '_').replace(/^[. ]+/, '').slice(0, 60) || 'file', dir = path.join(dataDir(), 'backups', safe(p.company));
  fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, safe(p.name)); if (path.relative(path.join(dataDir(), 'backups'), f).startsWith('..')) throw new Error('Bad file name'); fs.writeFileSync(f, String(p.json || ''));
  const old = fs.readdirSync(dir).filter(x => x.endsWith('.json')).sort(); old.slice(0, Math.max(0, old.length - 60)).forEach(x => { try { fs.unlinkSync(path.join(dir, x)); } catch (er) { } });
  return { path: f, kept: Math.min(old.length, 60) };
});
ipcMain.handle('desk:info', e => { if (!trusted(e)) throw new Error('Not allowed'); return { version: app.getVersion(), bundled: BUNDLED, dataDir: dataDir() }; });

/* ---------- local database on this PC (SQLite) ---------- */
const store = require('./store');
let db = null, dbFile = '';
function open() { const f = path.join(dataDir(), 'erp-local.db'); if (db && f === dbFile) return db; try { db && db.close(); } catch (e) { } db = store.openDb(f); dbFile = f; return db; }
ipcMain.handle('local:info', (e, fid) => { if (!trusted(e)) throw new Error('Not allowed'); const d = open(); return Object.assign({ path: dbFile, dir: dataDir() }, store.info(d, fid)); });
ipcMain.handle('local:send', (e, p) => { if (!trusted(e)) throw new Error('Not allowed'); const d = open(); const r = store.send(d, p); try { r.backup = store.backup(d, path.join(dataDir(), 'backups')); } catch (x) { r.backupError = x.message; } return r; });
ipcMain.handle('local:choose', async e => { if (!trusted(e)) throw new Error('Not allowed'); const r = await dialog.showOpenDialog({ title: 'Choose where to keep the local data', properties: ['openDirectory', 'createDirectory'] }); if (r.canceled || !r.filePaths[0]) return null; writeJ('local-db.json', Object.assign(readJ('local-db.json', {}), { dir: r.filePaths[0] })); return r.filePaths[0]; });
ipcMain.handle('local:open', e => { if (!trusted(e)) throw new Error('Not allowed'); fs.mkdirSync(dataDir(), { recursive: true }); return shell.openPath(dataDir()); });

/* ---------- notifications ---------- */
const live = new Set();
ipcMain.handle('win:settings', (e, p) => { if (!trusted(e)) throw new Error('Not allowed'); return p ? applyCfg(p) : winCfg(); });
ipcMain.on('win:notify', (e, p) => {
  if (!trusted(e) || !p || !Notification.isSupported()) return;
  const n = new Notification({ title: String(p.title || 'CORDO').slice(0, 120), body: String(p.body || '').slice(0, 400), silent: !!p.silent, icon: nativeImage.createFromPath(iconFile()) });
  live.add(n); n.on('click', () => { showWin(); if (mainWin) mainWin.webContents.send('win:navigate', String(p.route || '')); }); n.on('close', () => live.delete(n)); n.show();
  if (p.urgent && mainWin && !mainWin.isFocused()) { try { mainWin.flashFrame(true); } catch (x) { } }
});
ipcMain.on('win:badge', (e, p) => { if (!trusted(e) || !mainWin || !p) return; badgeCount = Math.max(0, p.count | 0); try { mainWin.setOverlayIcon(badgeCount && p.overlay ? nativeImage.createFromDataURL(p.overlay) : null, badgeCount ? badgeCount + ' notifications' : ''); } catch (x) { } refreshTray(); });
