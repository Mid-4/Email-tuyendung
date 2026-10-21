// Đăng nhập Google (OAuth "Desktop app": loopback 127.0.0.1 + PKCE) và gửi mail qua Gmail API.
// Chỉ xin quyền gmail.send (gửi thư) + email (biết đang đăng nhập tài khoản nào) — app không đọc được hộp thư.

const http = require('node:http');
const crypto = require('node:crypto');

const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/gmail.send'];
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const LOGIN_TIMEOUT_MS = 5 * 60 * 1000;

const b64url = (buf) => Buffer.from(buf).toString('base64url');

function decodeIdToken(idToken) {
  try {
    return JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString('utf8'));
  } catch {
    return {};
  }
}

async function postForm(url, params) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error_description || data.error || `HTTP ${res.status}`);
    err.code = data.error;
    throw err;
  }
  return data;
}

const DONE_PAGE = (ok, msg) => `<!doctype html><meta charset="utf-8"><title>Email Tuyển Dụng By 4</title>
<body style="font-family:Segoe UI,sans-serif;background:#0b0b0c;color:#e5e5e5;display:grid;place-items:center;height:100vh;margin:0">
<div style="text-align:center"><h2 style="color:${ok ? '#34d399' : '#f87171'}">${ok ? 'Đăng nhập thành công' : 'Đăng nhập thất bại'}</h2>
<p>${msg}</p></div></body>`;

/**
 * Mở trình duyệt hệ thống để đăng nhập Google, chờ Google redirect về server tạm trên 127.0.0.1.
 * Redirect về cổng cố định để client loại Web application cũng dùng được (khai báo đúng URI đó).
 * Trả về { refreshToken, accessToken, expiresAt, email }.
 */
let pending = null; // lần đăng nhập đang chờ — huỷ khi bấm đăng nhập lại để nhả cổng

function login({ clientId, clientSecret, port, openExternal }) {
  pending?.cancel();
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(16));

  return new Promise((resolve, reject) => {
    let timer = null;
    const done = () => {
      clearTimeout(timer);
      server.close();
      if (pending === me) pending = null;
    };
    const me = {
      cancel: () => {
        done();
        reject(new Error('Đã huỷ lần đăng nhập trước.'));
      },
    };
    pending = me;
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname !== '/') {
        res.writeHead(404).end();
        return;
      }
      const finish = (ok, msg, result) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(DONE_PAGE(ok, msg));
        done();
        ok ? resolve(result) : reject(new Error(msg));
      };

      if (url.searchParams.get('state') !== state) return finish(false, 'Sai mã state, hãy thử lại.');
      const error = url.searchParams.get('error');
      if (error) return finish(false, error === 'access_denied' ? 'Bạn đã huỷ cấp quyền.' : error);

      try {
        const tok = await postForm(TOKEN_URL, {
          code: url.searchParams.get('code'),
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
          code_verifier: verifier,
        });
        if (!tok.refresh_token) throw new Error('Google không trả refresh token, hãy thử đăng nhập lại.');
        const email = decodeIdToken(tok.id_token).email || '';
        finish(true, `Đã kết nối ${email}. Bạn có thể đóng tab này và quay lại app.`, {
          refreshToken: tok.refresh_token,
          accessToken: tok.access_token,
          expiresAt: Date.now() + (tok.expires_in - 60) * 1000,
          email,
        });
      } catch (e) {
        finish(false, `Không đổi được mã đăng nhập: ${e.message}`);
      }
    });

    const redirectUri = `http://127.0.0.1:${port}`;
    server.on('error', (e) => {
      done();
      reject(
        e.code === 'EADDRINUSE'
          ? new Error(`Cổng ${port} đang bị chương trình khác dùng — đổi "Cổng đăng nhập" trong Cài đặt (và cập nhật redirect URI trên Google Cloud nếu client là Web application).`)
          : e,
      );
    });
    server.listen(port, '127.0.0.1', () => {
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: SCOPES.join(' '),
        code_challenge: challenge,
        code_challenge_method: 'S256',
        access_type: 'offline',
        // select_account: luôn cho chọn tài khoản; consent: đảm bảo luôn nhận refresh token.
        prompt: 'select_account consent',
        state,
      });
      openExternal(`${AUTH_URL}?${params}`);
      timer = setTimeout(() => {
        done();
        reject(new Error('Hết thời gian chờ đăng nhập (5 phút).'));
      }, LOGIN_TIMEOUT_MS);
    });
  });
}

async function refreshAccessToken({ clientId, clientSecret, refreshToken }) {
  const tok = await postForm(TOKEN_URL, {
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });
  return { accessToken: tok.access_token, expiresAt: Date.now() + (tok.expires_in - 60) * 1000 };
}

async function revoke(token) {
  try {
    await postForm(REVOKE_URL, { token });
  } catch {
    /* token đã hết hạn/bị thu hồi — vẫn coi như đăng xuất */
  }
}

// --- Dựng thư MIME ---

/** Bỏ xuống dòng để không ai chèn thêm header qua tiêu đề/địa chỉ. */
const oneLine = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim();
const encodeWord = (s) => `=?UTF-8?B?${Buffer.from(oneLine(s), 'utf8').toString('base64')}?=`;
const wrap76 = (b64) => b64.replace(/.{1,76}/g, '$&\r\n');

const escapeHtml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const LOGO_CID = 'company-logo@email-tuyen-dung';

/** Nội dung mẫu là text thường -> HTML giữ xuống dòng, link bấm được; có logo thì đặt dưới cuối thư, căn trái. */
function textToHtml(text, withLogo) {
  const html = escapeHtml(text)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')
    .replace(/\r?\n/g, '<br>');
  const logo = withLogo
    ? `<img src="cid:${LOGO_CID}" alt="Logo" width="200" style="display:block;width:200px;height:auto;margin:20px 0 0 0;border:0">`
    : '';
  return `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#222">${html}${logo}</div>`;
}

const newBoundary = () => `rm_${crypto.randomBytes(12).toString('hex')}`;

function b64Part(boundary, headers, buf) {
  return [`--${boundary}`, ...headers, 'Content-Transfer-Encoding: base64', '', wrap76(buf.toString('base64'))].join('\r\n');
}

/**
 * Cấu trúc thư: alternative { text/plain, related { text/html, logo (cid) } }.
 * Logo nhúng dạng ảnh inline (cid) — Gmail/Outlook hiện ngay, không bị chặn như ảnh data: hay ảnh link ngoài.
 */
function buildMime({ fromName, fromEmail, to, subject, text, logo }) {
  const alt = newBoundary();
  const utf8 = (type) => `Content-Type: ${type}; charset="UTF-8"`;
  const htmlBuf = Buffer.from(textToHtml(text, !!logo), 'utf8');

  let htmlPart;
  if (logo) {
    const rel = newBoundary();
    htmlPart = [
      `--${alt}`,
      `Content-Type: multipart/related; boundary="${rel}"`,
      '',
      b64Part(rel, [utf8('text/html')], htmlBuf),
      b64Part(
        rel,
        [`Content-Type: ${logo.mime}; name="logo.png"`, `Content-ID: <${LOGO_CID}>`, 'Content-Disposition: inline; filename="logo.png"'],
        logo.data,
      ),
      `--${rel}--`,
    ].join('\r\n');
  } else {
    htmlPart = b64Part(alt, [utf8('text/html')], htmlBuf);
  }

  return [
    `From: ${encodeWord(fromName)} <${oneLine(fromEmail)}>`,
    `To: ${oneLine(to)}`,
    `Subject: ${encodeWord(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${alt}"`,
    '',
    b64Part(alt, [utf8('text/plain')], Buffer.from(text, 'utf8')),
    htmlPart,
    `--${alt}--`,
    '',
  ].join('\r\n');
}

async function sendMail(accessToken, mail) {
  const res = await fetch(SEND_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: b64url(buildMime(mail)) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data.id;
}

module.exports = { login, refreshAccessToken, revoke, sendMail, buildMime };
