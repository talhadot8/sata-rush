const { app, BrowserWindow, ipcMain, session, shell, Menu } = require('electron');
const path = require('path'), net = require('./server.js');
const root = path.join(__dirname, 'game');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-background-timer-throttling'); app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows'); // a LAN race goes on behind another window
app.commandLine.appendSwitch('force_high_performance_gpu'); // laptops with two graphics cards start games on the slow one
if (!process.env.TALHA_TEST) app.commandLine.appendSwitch('no-proxy-server'); // LAN races go straight to the other computer
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns,CalculateNativeWinOcclusion'); // lets two games on one network reach each other in an online room
if (!process.env.TALHA_TEST) app.setPath('userData', path.join(app.getPath('appData'), "Talha's Game")); // the game's first name: keeps the player's records after the rename
let origin, win;
const ours = e => { try { return new URL(e.senderFrame.url).origin === origin; } catch { return false; } };

async function start() {
  // A fixed local port keeps saved records; the page must be on localhost for the camera to be allowed.
  const local = net.serve(root); let port; try { port = await net.listen(local, 47810, '127.0.0.1'); } catch { port = await net.listen(local, 0, '127.0.0.1'); }
  origin = `http://127.0.0.1:${port}`; const camera = (type, from) => type === 'media' && String(from).startsWith(origin);
  session.defaultSession.setPermissionRequestHandler((wc, type, ok, d) => ok(camera(type, d.requestingUrl || d.securityOrigin || wc.getURL()) && !(d.mediaTypes || []).includes('audio')));
  session.defaultSession.setPermissionCheckHandler((wc, type, from) => camera(type, from));
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }]) : null); // a Mac app needs its menu for Cmd+Q
  win = new BrowserWindow({ width: 1280, height: 760, minWidth: 720, minHeight: 480, backgroundColor: '#020304', title: 'SaTa Rush', autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(origin + '/')) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
  win.webContents.on('before-input-event', (e, k) => { if (k.type === 'keyDown' && k.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
  win.loadURL(origin + '/' + (process.env.TALHA_TEST ? '?test=1' : ''));
}
ipcMain.handle('host', (e, name, limit) => { if (ours(e)) return net.host(root, String(name).slice(0, 14), limit); });
ipcMain.handle('stop', e => { if (ours(e)) return net.stop(); });
ipcMain.handle('find', e => { if (ours(e)) return net.find(); });
app.whenReady().then(start); app.on('window-all-closed', () => app.quit());
