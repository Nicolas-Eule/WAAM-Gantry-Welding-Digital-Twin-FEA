'use strict';
// Proceso principal de Electron: arranca el servidor local del gemelo y abre la ventana de escritorio.
const { app, BrowserWindow, Menu, shell, dialog, safeStorage, session } = require('electron');
const path = require('path'), fs = require('fs');
const { startServer } = require('./backend/server'), { secretos } = require('./backend/config'), { ENLACES } = require('./backend/galeria');
let ctx, win;
const datos = () => path.join(app.getPath('userData'), 'datos');
const SITIOS = new Set(['github.com', 'arges-un.github.io']);
const externo = u => { try { const x = new URL(u); if (x.protocol === 'https:' && SITIOS.has(x.hostname)) shell.openExternal(x.href); } catch { /* dirección inválida */ } };

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.enableSandbox();
  app.whenReady().then(async () => {
    const cifra = safeStorage.isEncryptionAvailable() && !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text');
    if (cifra) { secretos.cifrar = s => safeStorage.encryptString(s).toString('base64'); secretos.descifrar = s => safeStorage.decryptString(Buffer.from(s, 'base64')); }
    try { ctx = await startServer(process.env.DTWAAM_SELFTEST ? fs.mkdtempSync(path.join(app.getPath('temp'), 'dtwaam-')) : datos()); }
    catch (e) { dialog.showErrorBox('DT-WAAM', 'No se pudo iniciar el servidor local: ' + e.message); return app.quit(); }
    const base = `http://127.0.0.1:${ctx.port}`;
    // La ventana solo habla con su propio servidor local. Ningún permiso del sistema, salvo escribir en el portapapeles.
    session.defaultSession.setPermissionRequestHandler((w, p, ok) => ok(p === 'clipboard-sanitized-write')); session.defaultSession.setPermissionCheckHandler((w, p) => p === 'clipboard-sanitized-write');
    session.defaultSession.webRequest.onBeforeRequest((d, ok) => { let u; try { u = new URL(d.url); } catch { return ok({ cancel: true }); } ok({ cancel: !(['blob:', 'data:', 'devtools:'].includes(u.protocol) || u.host === `127.0.0.1:${ctx.port}`) }); });
    win = new BrowserWindow({ width: 1600, height: 950, minWidth: 1180, minHeight: 720, show: !process.env.DTWAAM_SELFTEST, backgroundColor: '#e3ebf4', title: 'DT-WAAM - Gemelo digital', icon: path.join(__dirname, 'web', 'assets', 'icono.png'), autoHideMenuBar: true, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false } });
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'Archivo', submenu: [{ label: 'Abrir carpeta de datos', click: () => shell.openPath(datos()) }, { type: 'separator' }, { role: 'quit', label: 'Salir' }] },
      { label: 'Edición', submenu: [{ role: 'undo', label: 'Deshacer' }, { role: 'redo', label: 'Rehacer' }, { type: 'separator' }, { role: 'cut', label: 'Cortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Pegar' }, { role: 'selectAll', label: 'Seleccionar todo' }] },
      { label: 'Ver', submenu: [{ role: 'reload', label: 'Recargar' }, { role: 'togglefullscreen', label: 'Pantalla completa' }, { role: 'toggleDevTools', label: 'Herramientas de desarrollo' }] },
      { label: 'Ayuda', submenu: [{ label: 'Repositorio y documentación', click: () => externo(ENLACES.repo) }, { label: 'Informar una vulnerabilidad', click: () => externo(ENLACES.vulnerabilidad) }, { label: 'Descargas', click: () => externo(ENLACES.descargas) }] }
    ]));
    win.webContents.setWindowOpenHandler(({ url }) => { externo(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(base + '/')) { e.preventDefault(); externo(url); } });
    win.webContents.on('will-attach-webview', e => e.preventDefault());
    if (!process.env.DTWAAM_SELFTEST) await win.loadURL(ctx.url);
    else {                                                         // verificación del paquete ya compilado
      setTimeout(() => app.exit(2), 180000); let r; try { await win.loadURL(ctx.url); r = await win.webContents.executeJavaScript('window.autoprueba()'); } catch (e) { r = { error: String(e) }; }
      fs.writeFileSync(process.env.DTWAAM_SELFTEST, JSON.stringify({ version: app.getVersion(), secretosCifrados: cifra, ...r }, null, 1)); app.exit(r.ok ? 0 : 1);
    }
  });
  app.on('window-all-closed', () => { if (ctx) ctx.twin.stop(); app.quit(); });
}
