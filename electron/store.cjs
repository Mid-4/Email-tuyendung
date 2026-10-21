// Lưu cấu hình + mẫu mail + các tài khoản Gmail đã đăng nhập vào userData của app.
// Client Secret và refresh token từng tài khoản được mã hoá bằng safeStorage (DPAPI trên Windows).

const fs = require('node:fs');
const path = require('node:path');
const { app, safeStorage } = require('electron');
const { DEFAULT_TEMPLATES } = require('./templates.cjs');

const FILE = () => path.join(app.getPath('userData'), 'settings.json');

const DEFAULTS = {
  // OAuth client tạo trên Google Cloud (Desktop app hoặc Web application — xem README).
  clientId: '',
  clientSecret: '',
  // Cổng cố định cho redirect http://127.0.0.1:<cổng> — client Web phải khai báo đúng URI này.
  redirectPort: 8765,
  // Nhiều tài khoản cùng lúc; activeEmail = tài khoản đang gửi. Mỗi tài khoản 1 trong 2 loại:
  //   { type: 'google', email, refreshToken }                         — Gmail / Google Workspace (OAuth)
  //   { type: 'smtp', email, host, port, secure, username, password } — mọi email khác (Zoho, M365, hosting...)
  accounts: [],
  activeEmail: '',
  // Thông tin chung chèn vào mẫu mail.
  companyName: 'Kozmoz Studio',
  senderName: 'Phòng Nhân sự',
  address: '',
  hotline: '',
  defaultTime: '09:00',
  delayMs: 800,
  templates: DEFAULT_TEMPLATES,
};

function encrypt(plain) {
  if (!plain) return '';
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return `enc:${safeStorage.encryptString(plain).toString('base64')}`;
    }
  } catch {
    /* OS không hỗ trợ -> lưu thô */
  }
  return plain;
}

function decrypt(stored) {
  if (!stored) return '';
  if (!String(stored).startsWith('enc:')) return stored;
  try {
    return safeStorage.decryptString(Buffer.from(String(stored).slice(4), 'base64'));
  } catch {
    return ''; // đổi máy/user Windows -> coi như chưa có
  }
}

function load() {
  let raw = {};
  try {
    raw = JSON.parse(fs.readFileSync(FILE(), 'utf8'));
  } catch {
    return { ...DEFAULTS };
  }
  const { refreshToken: legacyToken, accountEmail: legacyEmail, ...rest } = raw;
  const out = { ...DEFAULTS, ...rest };
  out.clientSecret = decrypt(raw.clientSecret);
  out.accounts = (Array.isArray(raw.accounts) ? raw.accounts : [])
    .map((a) =>
      a.type === 'smtp'
        ? { ...a, password: decrypt(a.password) }
        : { type: 'google', email: a.email, refreshToken: decrypt(a.refreshToken) },
    )
    .filter((a) => a.email && (a.type === 'smtp' ? a.password : a.refreshToken));
  // Bản 0.1.0 chỉ lưu 1 tài khoản -> chuyển sang danh sách.
  const oldToken = decrypt(legacyToken);
  if (oldToken && legacyEmail && !out.accounts.some((a) => a.email === legacyEmail)) {
    out.accounts.push({ type: 'google', email: legacyEmail, refreshToken: oldToken });
    out.activeEmail = out.activeEmail || legacyEmail;
  }
  if (!out.accounts.some((a) => a.email === out.activeEmail)) out.activeEmail = out.accounts[0]?.email ?? '';
  if (!Array.isArray(out.templates)) out.templates = DEFAULT_TEMPLATES;
  return out;
}

function save(patch) {
  const next = { ...load(), ...patch };
  const onDisk = {
    ...next,
    clientSecret: encrypt(next.clientSecret),
    accounts: next.accounts.map((a) =>
      a.type === 'smtp' ? { ...a, password: encrypt(a.password) } : { ...a, refreshToken: encrypt(a.refreshToken) },
    ),
  };
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  fs.writeFileSync(FILE(), JSON.stringify(onDisk, null, 2), 'utf8');
  return next;
}

module.exports = { load, save, DEFAULT_TEMPLATES };
