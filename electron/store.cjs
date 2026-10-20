// Lưu cấu hình + mẫu mail + phiên đăng nhập Google vào userData của app.
// Client Secret và refresh token được mã hoá bằng safeStorage (DPAPI trên Windows).

const fs = require('node:fs');
const path = require('node:path');
const { app, safeStorage } = require('electron');
const { DEFAULT_TEMPLATES } = require('./templates.cjs');

const FILE = () => path.join(app.getPath('userData'), 'settings.json');

const DEFAULTS = {
  // OAuth client loại "Desktop app" tạo trên Google Cloud (xem README).
  clientId: '',
  clientSecret: '',
  // Phiên đăng nhập hiện tại.
  refreshToken: '',
  accountEmail: '',
  // Thông tin chung chèn vào mẫu mail.
  companyName: 'Kozmoz Studio',
  senderName: 'Phòng Nhân sự',
  address: '',
  hotline: '',
  defaultTime: '09:00',
  delayMs: 800,
  templates: DEFAULT_TEMPLATES,
};

const SECRET_FIELDS = ['clientSecret', 'refreshToken'];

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
  try {
    const raw = JSON.parse(fs.readFileSync(FILE(), 'utf8'));
    const out = { ...DEFAULTS, ...raw };
    for (const f of SECRET_FIELDS) out[f] = decrypt(raw[f]);
    if (!Array.isArray(out.templates)) out.templates = DEFAULT_TEMPLATES;
    return out;
  } catch {
    return { ...DEFAULTS };
  }
}

function save(patch) {
  const next = { ...load(), ...patch };
  const onDisk = { ...next };
  for (const f of SECRET_FIELDS) onDisk[f] = encrypt(next[f]);
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  fs.writeFileSync(FILE(), JSON.stringify(onDisk, null, 2), 'utf8');
  return next;
}

module.exports = { load, save, DEFAULT_TEMPLATES };
