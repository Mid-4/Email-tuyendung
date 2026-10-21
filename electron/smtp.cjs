// Gửi mail qua SMTP cho email KHÔNG chạy trên Google (Zoho, Microsoft 365/Outlook, Yahoo, mail hosting cPanel...).
// Dùng chung bản MIME (kèm logo) với đường Gmail API, chỉ khác chỗ gửi.

const dns = require('node:dns').promises;
const nodemailer = require('nodemailer');

const PRESETS = {
  zoho: { label: 'Zoho Mail', host: 'smtp.zoho.com', port: 465, secure: true },
  outlook: { label: 'Microsoft 365 / Outlook', host: 'smtp.office365.com', port: 587, secure: false },
  yahoo: { label: 'Yahoo Mail', host: 'smtp.mail.yahoo.com', port: 465, secure: true },
  gmail: { label: 'Gmail (mật khẩu ứng dụng)', host: 'smtp.gmail.com', port: 465, secure: true },
  lark: { label: 'Lark Mail', host: 'smtp.larksuite.com', port: 465, secure: true },
  feishu: { label: 'Feishu Mail', host: 'smtp.feishu.cn', port: 465, secure: true },
};

const NOTES = {
  google: 'Email này chạy trên Google — nên dùng nút "Đăng nhập Google" (không cần mật khẩu). Muốn dùng SMTP thì phải tạo Mật khẩu ứng dụng (App Password).',
  outlook: 'Microsoft 365: quản trị viên phải bật "Authenticated SMTP" cho hộp thư này; nếu bật xác minh 2 bước thì dùng Mật khẩu ứng dụng.',
  zoho: 'Zoho: nếu bật xác minh 2 bước thì dùng Mật khẩu ứng dụng. Tài khoản Zoho ở EU/IN thì đổi máy chủ thành smtp.zoho.eu / smtp.zoho.in.',
  yahoo: 'Yahoo: bắt buộc dùng Mật khẩu ứng dụng (Account security → Generate app password).',
  lark: 'Lark Mail: KHÔNG dùng mật khẩu đăng nhập Lark. Mở app Lark trên máy tính → Cài đặt (Settings) → Email → Đăng nhập ứng dụng email bên thứ ba (Third-party email client login) → Set Up Now → Generate, rồi dán mật khẩu được tạo vào đây. Nếu không thấy mục này, quản trị viên Lark phải bật quyền dùng ứng dụng email bên thứ ba.',
  hosting: 'Mail hosting (cPanel...): máy chủ thường là mail.<tên miền>, cổng 465 SSL. Kiểm tra lại trong trang quản lý hosting nếu không kết nối được.',
};

/**
 * Tra bản ghi MX. Một số máy để DNS nội bộ (vd 127.0.0.1) từ chối kiểu tra cứu của Node,
 * nên thử lần lượt: DNS hệ thống -> DNS công cộng -> DNS qua HTTPS (dns.google). Lỗi hết -> [].
 */
async function lookupMx(domain) {
  const names = (list) => list.map((r) => r.exchange.toLowerCase());
  const withTimeout = (p) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]);
  try {
    return names(await withTimeout(dns.resolveMx(domain)));
  } catch {}
  try {
    const r = new dns.Resolver();
    r.setServers(['8.8.8.8', '1.1.1.1']);
    return names(await withTimeout(r.resolveMx(domain)));
  } catch {}
  try {
    const res = await withTimeout(fetch(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=MX`));
    const data = await res.json();
    return (data.Answer || []).map((a) => String(a.data).split(' ').pop().replace(/\.$/, '').toLowerCase());
  } catch {}
  return [];
}

/** Đoán cấu hình SMTP từ địa chỉ email (đọc bản ghi MX của tên miền). */
async function detect(email) {
  const domain = String(email).split('@')[1]?.toLowerCase() || '';
  if (/^(gmail|googlemail)\.com$/.test(domain)) return { provider: 'google', ...PRESETS.gmail, label: 'Google (Gmail / Workspace)', note: NOTES.google };
  if (/^(outlook|hotmail|live|msn)\.com$/.test(domain)) return { provider: 'outlook', ...PRESETS.outlook, note: NOTES.outlook };
  if (/^yahoo\./.test(domain)) return { provider: 'yahoo', ...PRESETS.yahoo, note: NOTES.yahoo };
  if (/^zoho(mail)?\.com$/.test(domain)) return { provider: 'zoho', ...PRESETS.zoho, note: NOTES.zoho };

  const mx = (await lookupMx(domain)).join(' ');
  if (/google\.com|googlemail\.com/.test(mx)) return { provider: 'google', ...PRESETS.gmail, label: 'Google (Gmail / Workspace)', note: NOTES.google };
  if (/outlook\.com|office365|microsoft/.test(mx)) return { provider: 'outlook', ...PRESETS.outlook, note: NOTES.outlook };
  if (/larksuite\.com|larkoffice\.com/.test(mx)) return { provider: 'lark', ...PRESETS.lark, note: NOTES.lark };
  if (/feishu\.cn/.test(mx)) return { provider: 'lark', ...PRESETS.feishu, note: NOTES.lark };
  if (/zoho/.test(mx)) return { provider: 'zoho', ...PRESETS.zoho, note: NOTES.zoho };
  if (/yahoo/.test(mx)) return { provider: 'yahoo', ...PRESETS.yahoo, note: NOTES.yahoo };
  return { provider: 'hosting', label: 'Mail hosting', host: `mail.${domain}`, port: 465, secure: true, note: NOTES.hosting };
}

function transport(acc) {
  return nodemailer.createTransport({
    host: acc.host,
    port: Number(acc.port),
    secure: !!acc.secure, // true = SSL/TLS (465), false = STARTTLS (587)
    requireTLS: !acc.secure,
    auth: { user: acc.username || acc.email, pass: acc.password },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
  });
}

/** Lỗi SMTP thường gặp -> câu dễ hiểu. */
function friendly(e) {
  const m = String(e?.message || e);
  if (e?.code === 'EAUTH' || /535|auth/i.test(m)) return `Sai email/mật khẩu hoặc nhà cung cấp chặn đăng nhập SMTP (${m}). Nếu tài khoản bật xác minh 2 bước, hãy dùng Mật khẩu ứng dụng.`;
  if (['ENOTFOUND', 'EDNS'].includes(e?.code)) return `Không tìm thấy máy chủ ${e?.hostname || ''} — kiểm tra lại ô Máy chủ SMTP.`;
  if (['ETIMEDOUT', 'ECONNECTION', 'ECONNREFUSED', 'ESOCKET'].includes(e?.code)) return `Không kết nối được máy chủ SMTP (${m}). Kiểm tra máy chủ/cổng/kiểu bảo mật, hoặc mạng đang chặn cổng.`;
  return m;
}

const CONNECT_ERRORS = ['ENOTFOUND', 'EDNS', 'ETIMEDOUT', 'ECONNECTION', 'ECONNREFUSED', 'ESOCKET'];

async function tryVerify(acc) {
  const t = transport(acc);
  try {
    await t.verify();
  } finally {
    t.close();
  }
}

/**
 * Kiểm tra đăng nhập SMTP. Nếu KHÔNG KẾT NỐI được (sai máy chủ/cổng — hay gặp khi app đoán cấu hình mail hosting),
 * tự thử các cấu hình phổ biến: đổi SSL 465 <-> STARTTLS 587, smtp.<miền>, mail.<miền>.
 * Sai mật khẩu thì dừng ngay (máy chủ đúng rồi). Trả về cấu hình chạy được.
 */
async function verify(acc) {
  const domain = acc.email.split('@')[1];
  const ssl = (host) => ({ host, port: 465, secure: true });
  const tls = (host) => ({ host, port: 587, secure: false });
  const swap = acc.secure ? tls(acc.host) : ssl(acc.host);
  const candidates = [
    { host: acc.host, port: acc.port, secure: acc.secure },
    swap,
    ssl(`smtp.${domain}`),
    tls(`smtp.${domain}`),
    ssl(`mail.${domain}`),
    tls(`mail.${domain}`),
  ].filter((c, i, all) => all.findIndex((x) => x.host === c.host && x.port === c.port && x.secure === c.secure) === i);

  let firstError = null;
  for (const c of candidates) {
    try {
      await tryVerify({ ...acc, ...c });
      return { ...acc, ...c };
    } catch (e) {
      firstError ??= e;
      if (!CONNECT_ERRORS.includes(e?.code)) throw new Error(friendly(e)); // sai mật khẩu... -> không thử tiếp
    }
  }
  throw new Error(
    `${friendly(firstError)} Đã thử tự động: ${candidates.map((c) => `${c.host}:${c.port}`).join(', ')} — đều không được. ` +
      'Hãy xem đúng máy chủ SMTP trong trang quản lý email/hosting và nhập ở "Cấu hình máy chủ".',
  );
}

/** Gửi 1 thư MIME đã dựng sẵn. */
async function sendRaw(t, { from, to, raw }) {
  try {
    await t.sendMail({ envelope: { from, to }, raw });
  } catch (e) {
    throw new Error(friendly(e));
  }
}

module.exports = { detect, verify, transport, sendRaw, PRESETS };
