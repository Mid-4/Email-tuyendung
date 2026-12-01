// Electron main: cửa sổ app + đăng nhập Google + gửi mail. Renderer chỉ vẽ UI và gọi qua IPC (preload.cjs).

const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const store = require('./store.cjs');
const gmail = require('./gmail.cjs');
const smtp = require('./smtp.cjs');

// Locale vi để ô chọn ngày hiển thị dd/mm/yyyy.
app.commandLine.appendSwitch('lang', 'vi');

const isDev = !!process.env.ELECTRON_DEV;
let win = null;
let cancelRequested = false;
let sending = false;

// Access token (1h) theo từng tài khoản, giữ trong RAM; hết hạn thì đổi lại bằng refresh token đã lưu.
const access = new Map(); // email -> { token, expiresAt }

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
  const { clientSecret, accounts, ...rest } = s;
  return {
    ...rest,
    accounts: accounts.map((a) => ({ email: a.email, type: a.type })),
    hasClientSecret: !!clientSecret,
    loggedIn: !!s.activeEmail,
  };
}

const EDITABLE = [
  'clientId',
  'clientSecret',
  'redirectPort',
  'companyName',
  'senderName',
  'address',
  'hotline',
  'defaultTime',
  'delayMs',
];

ipcMain.handle('settings:get', () => publicSettings(store.load()));

ipcMain.handle('settings:save', (_e, patch) => {
  const clean = {};
  for (const k of EDITABLE) {
    if (patch[k] === undefined) continue;
    // Ô secret để trống nghĩa là giữ secret cũ.
    if (k === 'clientSecret' && !patch[k]) continue;
    clean[k] = typeof patch[k] === 'string' ? patch[k].trim() : patch[k];
  }
  if (clean.redirectPort !== undefined) {
    const p = Number(clean.redirectPort);
    if (!Number.isInteger(p) || p < 1024 || p > 65535) throw new Error('Cổng đăng nhập phải là số từ 1024 đến 65535.');
    clean.redirectPort = p;
  }
  // Đổi OAuth client thì các phiên cũ không còn dùng được.
  const cur = store.load();
  if (clean.clientId !== undefined && clean.clientId !== cur.clientId) {
    Object.assign(clean, { accounts: [], activeEmail: '' });
    access.clear();
  }
  return publicSettings(store.save(clean));
});

ipcMain.handle('templates:save', (_e, templates) => publicSettings(store.save({ templates })));
ipcMain.handle('templates:reset', () => publicSettings(store.save({ templates: store.DEFAULT_TEMPLATES })));

// --- Tài khoản: thêm / chọn / đăng xuất ---

ipcMain.handle('auth:login', async () => {
  const s = store.load();
  if (!s.clientId || !s.clientSecret) {
    throw new Error('Chưa nhập Google Client ID / Client Secret trong Cài đặt.');
  }
  const r = await gmail.login({
    clientId: s.clientId,
    clientSecret: s.clientSecret,
    port: s.redirectPort,
    openExternal: (url) => shell.openExternal(url),
  });
  if (!r.email) throw new Error('Google không trả về địa chỉ email, hãy thử lại.');
  // Đăng nhập lại cùng tài khoản -> thay token cũ (thu hồi token cũ cho gọn).
  const old = s.accounts.find((a) => a.email === r.email);
  if (old?.type === 'google' && old.refreshToken !== r.refreshToken) gmail.revoke(old.refreshToken);
  const accounts = [
    ...s.accounts.filter((a) => a.email !== r.email),
    { type: 'google', email: r.email, refreshToken: r.refreshToken },
  ];
  access.set(r.email, { token: r.accessToken, expiresAt: r.expiresAt });
  win?.focus();
  return publicSettings(store.save({ accounts, activeEmail: r.email }));
});

// --- Email khác (SMTP) ---

ipcMain.handle('smtp:detect', (_e, email) => smtp.detect(email));

/** Kiểm tra kết nối + đăng nhập SMTP thật, đạt mới lưu tài khoản. */
ipcMain.handle('smtp:add', async (_e, input) => {
  const email = String(input.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Email không hợp lệ.');
  const port = Number(input.port);
  if (!input.host || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Máy chủ / cổng SMTP không hợp lệ.');
  const s = store.load();
  const old = s.accounts.find((a) => a.email === email && a.type === 'smtp');
  const acc = {
    type: 'smtp',
    email,
    host: String(input.host).trim(),
    port,
    secure: !!input.secure,
    username: String(input.username || '').trim() || email,
    // Để trống mật khẩu khi sửa tài khoản cũ = giữ mật khẩu cũ.
    // trim: copy mật khẩu ứng dụng hay dính khoảng trắng / xuống dòng ở 2 đầu -> Lark/Gmail báo sai mật khẩu.
    password: String(input.password || '').trim() || old?.password || '',
  };
  if (!acc.password) throw new Error('Chưa nhập mật khẩu.');
  const working = await smtp.verify(acc); // có thể là cấu hình khác nếu app tự dò ra
  const accounts = [...s.accounts.filter((a) => a.email !== email), working];
  return publicSettings(store.save({ accounts, activeEmail: email }));
});

/** Cấu hình SMTP đã lưu (không kèm mật khẩu) để mở lại form sửa. */
ipcMain.handle('smtp:get', (_e, email) => {
  const acc = store.load().accounts.find((a) => a.email === email && a.type === 'smtp');
  if (!acc) return null;
  const { password, ...rest } = acc;
  return rest;
});

ipcMain.handle('auth:switch', (_e, email) => {
  const s = store.load();
  if (!s.accounts.some((a) => a.email === email)) throw new Error('Tài khoản không tồn tại.');
  return publicSettings(store.save({ activeEmail: email }));
});

ipcMain.handle('auth:logout', async (_e, email) => {
  const s = store.load();
  const acc = s.accounts.find((a) => a.email === email);
  if (acc?.type === 'google') await gmail.revoke(acc.refreshToken);
  access.delete(email);
  const accounts = s.accounts.filter((a) => a.email !== email);
  const activeEmail = s.activeEmail === email ? accounts[0]?.email ?? '' : s.activeEmail;
  return publicSettings(store.save({ accounts, activeEmail }));
});

async function getAccessToken(email) {
  const cached = access.get(email);
  if (cached && Date.now() < cached.expiresAt) return cached.token;
  const s = store.load();
  const acc = s.accounts.find((a) => a.email === email && a.type === 'google');
  if (!acc) throw new Error(`Tài khoản ${email} chưa đăng nhập.`);
  try {
    const r = await gmail.refreshAccessToken({ clientId: s.clientId, clientSecret: s.clientSecret, refreshToken: acc.refreshToken });
    access.set(email, { token: r.accessToken, expiresAt: r.expiresAt });
    return r.accessToken;
  } catch (e) {
    if (e.code === 'invalid_grant') {
      // Bị thu hồi quyền / đổi mật khẩu / hết hạn 7 ngày (app ở chế độ Testing) -> bỏ tài khoản, buộc đăng nhập lại.
      const accounts = s.accounts.filter((a) => a.email !== email);
      store.save({ accounts, activeEmail: s.activeEmail === email ? accounts[0]?.email ?? '' : s.activeEmail });
      win?.webContents.send('auth:expired', email);
      throw new Error(`Phiên đăng nhập ${email} đã hết hạn, hãy đăng nhập lại.`);
    }
    throw e;
  }
}

// --- Gửi mail ---

// Logo công ty nhúng góc trái trên cùng của mỗi thư.
const LOGO_PATH = path.join(__dirname, 'assets', 'logo.png');
function loadLogo() {
  try {
    return { mime: 'image/png', data: fs.readFileSync(LOGO_PATH) };
  } catch {
    return null; // thiếu file logo -> vẫn gửi thư không logo
  }
}

ipcMain.handle('logo:get', () => {
  const logo = loadLogo();
  return logo ? `data:${logo.mime};base64,${logo.data.toString('base64')}` : '';
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sendProgress = (p) => win?.webContents.send('mail:progress', p);

/** mails: [{ to, subject, text }] đã render sẵn ở renderer. Gửi tuần tự từ tài khoản đang chọn, mỗi người 1 thư riêng. */
ipcMain.handle('mail:send', async (_e, { mails }) => {
  if (sending) throw new Error('Đang gửi đợt khác.');
  const s = store.load();
  const from = s.activeEmail;
  const account = s.accounts.find((a) => a.email === from);
  if (!account) throw new Error('Chưa có tài khoản gửi — đăng nhập Google hoặc thêm email SMTP.');
  // SMTP: giữ 1 kết nối cho cả đợt gửi.
  const smtpTransport = account.type === 'smtp' ? await smtp.transport(account) : null;
  sending = true;
  cancelRequested = false;
  const logo = loadLogo();
  const results = [];

  const sendOne = async (mail) => {
    if (smtpTransport) {
      await smtp.sendRaw(smtpTransport, { from, to: mail.to, raw: gmail.buildMime(mail) });
      return;
    }
    try {
      await gmail.sendMail(await getAccessToken(from), mail);
    } catch (err) {
      if (err.status !== 401) throw err;
      access.delete(from); // token bị từ chối -> đổi token mới, thử lại 1 lần
      await gmail.sendMail(await getAccessToken(from), mail);
    }
  };

  try {
    for (let i = 0; i < mails.length; i++) {
      const m = mails[i];
      if (cancelRequested) {
        results.push({ to: m.to, ok: false, error: 'Đã huỷ' });
        sendProgress({ index: i, to: m.to, status: 'cancelled' });
        continue;
      }
      sendProgress({ index: i, to: m.to, status: 'sending' });
      const mail = { fromName: s.senderName, fromEmail: from, ...m, logo };
      try {
        await sendOne(mail);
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
    smtpTransport?.close();
  }
  return results;
});

ipcMain.handle('mail:cancel', () => {
  cancelRequested = true;
});

ipcMain.handle('shell:open', (_e, url) => {
  if (/^https:\/\//.test(url)) shell.openExternal(url);
});

// --- Tự cập nhật từ GitHub Releases (Mid-4/Email-tuyendung) ---
// Mở app -> kiểm tra bản mới -> tải ngầm -> báo UI; bấm "Khởi động lại" hoặc tắt app là tự cài bản mới.

let updateReady = null; // version đã tải xong, chờ cài

function setupAutoUpdate() {
  if (isDev) return;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  const send = (p) => win?.webContents.send('update:status', p);
  autoUpdater.on('update-available', (i) => send({ state: 'downloading', version: i.version }));
  autoUpdater.on('update-downloaded', (i) => {
    updateReady = i.version;
    send({ state: 'ready', version: i.version });
  });
  // Mất mạng / GitHub lỗi -> bỏ qua, lần mở sau kiểm tra lại.
  autoUpdater.on('error', (e) => console.error('[update]', e?.message));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 4 * 60 * 60 * 1000); // để app mở cả ngày vẫn nhận bản mới

  ipcMain.handle('update:install', () => {
    if (sending) throw new Error('Đang gửi mail, đợi gửi xong rồi cập nhật.');
    autoUpdater.quitAndInstall(true, true);
  });
}

ipcMain.handle('update:get', () => (updateReady ? { state: 'ready', version: updateReady } : null));

app.whenReady().then(() => {
  createWindow();
  setupAutoUpdate();
});
app.on('window-all-closed', () => app.quit());
