// Electron main: cửa sổ app + đăng nhập Google + gửi mail. Renderer chỉ vẽ UI và gọi qua IPC (preload.cjs).

const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');

const store = require('./store.cjs');
const gmail = require('./gmail.cjs');

// Locale vi để ô chọn ngày hiển thị dd/mm/yyyy.
app.commandLine.appendSwitch('lang', 'vi');

const isDev = !!process.env.ELECTRON_DEV;
let win = null;
let cancelRequested = false;
let sending = false;

// Access token (1h) giữ trong RAM, hết hạn thì đổi lại bằng refresh token đã lưu.
let access = { token: '', expiresAt: 0 };

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 600,
    backgroundColor: '#0b0b0c',
    autoHideMenuBar: true,
    title: 'Email Tuyển Dụng By 4',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.removeMenu();

  if (isDev) {
    win.loadURL('http://127.0.0.1:5179');
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

/** Bỏ field bí mật khỏi dữ liệu trả về UI, chỉ giữ cờ "đã có hay chưa". */
function publicSettings(s) {
  const { clientSecret, refreshToken, ...rest } = s;
  return {
    ...rest,
    hasClientSecret: !!clientSecret,
    loggedIn: !!refreshToken && !!s.accountEmail,
  };
}

const EDITABLE = ['clientId', 'clientSecret', 'companyName', 'senderName', 'address', 'hotline', 'defaultTime', 'delayMs'];

ipcMain.handle('settings:get', () => publicSettings(store.load()));

ipcMain.handle('settings:save', (_e, patch) => {
  const clean = {};
  for (const k of EDITABLE) {
    if (patch[k] === undefined) continue;
    // Ô secret để trống nghĩa là giữ secret cũ.
    if (k === 'clientSecret' && !patch[k]) continue;
    clean[k] = typeof patch[k] === 'string' ? patch[k].trim() : patch[k];
  }
  // Đổi OAuth client thì phiên cũ không còn dùng được.
  const cur = store.load();
  if (clean.clientId !== undefined && clean.clientId !== cur.clientId) {
    Object.assign(clean, { refreshToken: '', accountEmail: '' });
    access = { token: '', expiresAt: 0 };
  }
  return publicSettings(store.save(clean));
});

ipcMain.handle('templates:save', (_e, templates) => publicSettings(store.save({ templates })));
ipcMain.handle('templates:reset', () => publicSettings(store.save({ templates: store.DEFAULT_TEMPLATES })));

// --- Đăng nhập / đăng xuất ---

ipcMain.handle('auth:login', async () => {
  const s = store.load();
  if (!s.clientId || !s.clientSecret) {
    throw new Error('Chưa nhập Google Client ID / Client Secret trong Cài đặt.');
  }
  const r = await gmail.login({
    clientId: s.clientId,
    clientSecret: s.clientSecret,
    openExternal: (url) => shell.openExternal(url),
  });
  // Đăng nhập tài khoản mới -> thu hồi phiên cũ.
  if (s.refreshToken && s.refreshToken !== r.refreshToken) gmail.revoke(s.refreshToken);
  access = { token: r.accessToken, expiresAt: r.expiresAt };
  win?.focus();
  return publicSettings(store.save({ refreshToken: r.refreshToken, accountEmail: r.email }));
});

ipcMain.handle('auth:logout', async () => {
  const s = store.load();
  if (s.refreshToken) await gmail.revoke(s.refreshToken);
  access = { token: '', expiresAt: 0 };
  return publicSettings(store.save({ refreshToken: '', accountEmail: '' }));
});

async function getAccessToken() {
  if (access.token && Date.now() < access.expiresAt) return access.token;
  const s = store.load();
  if (!s.refreshToken) throw new Error('Chưa đăng nhập Gmail.');
  try {
    const r = await gmail.refreshAccessToken(s);
    access = { token: r.accessToken, expiresAt: r.expiresAt };
    return access.token;
  } catch (e) {
    if (e.code === 'invalid_grant') {
      // Bị thu hồi quyền / đổi mật khẩu -> buộc đăng nhập lại.
      store.save({ refreshToken: '', accountEmail: '' });
      win?.webContents.send('auth:expired');
      throw new Error('Phiên đăng nhập Gmail đã hết hạn, hãy đăng nhập lại.');
    }
    throw e;
  }
}

// --- Gửi mail ---

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sendProgress = (p) => win?.webContents.send('mail:progress', p);

/** mails: [{ to, subject, text }] đã render sẵn ở renderer. Gửi tuần tự, mỗi người 1 thư riêng. */
ipcMain.handle('mail:send', async (_e, { mails }) => {
  if (sending) throw new Error('Đang gửi đợt khác.');
  sending = true;
  cancelRequested = false;
  const s = store.load();
  const results = [];
  try {
    for (let i = 0; i < mails.length; i++) {
      const m = mails[i];
      if (cancelRequested) {
        results.push({ to: m.to, ok: false, error: 'Đã huỷ' });
        sendProgress({ index: i, to: m.to, status: 'cancelled' });
        continue;
      }
      sendProgress({ index: i, to: m.to, status: 'sending' });
      try {
        let token = await getAccessToken();
        try {
          await gmail.sendMail(token, { fromName: s.senderName, fromEmail: s.accountEmail, ...m });
        } catch (err) {
          if (err.status !== 401) throw err;
          access = { token: '', expiresAt: 0 }; // token bị từ chối -> đổi token mới, thử lại 1 lần
          token = await getAccessToken();
          await gmail.sendMail(token, { fromName: s.senderName, fromEmail: s.accountEmail, ...m });
        }
        results.push({ to: m.to, ok: true });
        sendProgress({ index: i, to: m.to, status: 'sent' });
      } catch (err) {
        results.push({ to: m.to, ok: false, error: err.message });
        sendProgress({ index: i, to: m.to, status: 'error', error: err.message });
      }
      if (i < mails.length - 1) await sleep(Number(s.delayMs) || 0);
    }
  } finally {
    sending = false;
  }
  return results;
});

ipcMain.handle('mail:cancel', () => {
  cancelRequested = true;
});

ipcMain.handle('shell:open', (_e, url) => {
  if (/^https:\/\//.test(url)) shell.openExternal(url);
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
