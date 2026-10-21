import { useState } from 'react';
import type { Settings, SmtpConfig, SmtpDetect, SmtpInput } from '../types';
import { errMsg } from '../lib';

interface Props {
  /** Có = sửa tài khoản SMTP đã lưu (mật khẩu để trống = giữ nguyên). */
  initial: SmtpConfig | null;
  onSaved(s: Settings): void;
  onUseGoogle(): void;
  onClose(): void;
}

export default function SmtpModal({ initial, onSaved, onUseGoogle, onClose }: Props) {
  const [f, setF] = useState<SmtpInput>(
    initial ? { ...initial, password: '' } : { email: '', password: '', host: '', port: 465, secure: true, username: '' },
  );
  const [detected, setDetected] = useState<SmtpDetect | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(!!initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = <K extends keyof SmtpInput>(k: K, v: SmtpInput[K]) => setF((x) => ({ ...x, [k]: v }));

  /** Gõ xong email -> đoán máy chủ theo tên miền (đọc MX). */
  const detect = async () => {
    if (initial || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return;
    setDetecting(true);
    try {
      const d = await window.api.detectSmtp(f.email.trim());
      setDetected(d);
      setF((x) => ({ ...x, host: d.host, port: d.port, secure: d.secure }));
    } catch {
      /* đoán không được thì người dùng tự nhập */
    } finally {
      setDetecting(false);
    }
  };

  const setSecure = (secure: boolean) =>
    setF((x) => ({ ...x, secure, port: secure && x.port === 587 ? 465 : !secure && x.port === 465 ? 587 : x.port }));

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      onSaved(await window.api.addSmtp({ ...f, email: f.email.trim() }));
      onClose();
    } catch (e) {
      setError(errMsg(e));
      setShowAdvanced(true);
    } finally {
      setSaving(false);
    }
  };

  const input = 'w-full rounded bg-neutral-900 border border-neutral-700 px-3 py-2 text-sm outline-none focus:border-sky-500';
  const label = 'block text-xs text-neutral-400 mb-1';

  return (
    <div className="fixed inset-0 z-50 bg-black/70 grid place-items-center p-6" onMouseDown={onClose}>
      <div
        className="w-full max-w-lg max-h-full overflow-auto rounded-lg bg-neutral-900 border border-neutral-700 p-6 space-y-4"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div>
          <h2 className="text-lg font-semibold">{initial ? 'Sửa email SMTP' : 'Thêm email khác (SMTP)'}</h2>
          <p className="text-xs text-neutral-500 mt-1">
            Dùng cho email công ty không chạy trên Google: Lark, Zoho, Microsoft 365/Outlook, Yahoo, mail của hosting (cPanel...).
          </p>
        </div>

        <div>
          <label className={label}>Email</label>
          <input
            className={input}
            value={f.email}
            disabled={!!initial}
            placeholder="ten@congty.com"
            onChange={(e) => set('email', e.target.value)}
            onBlur={detect}
            autoFocus={!initial}
          />
        </div>

        {detecting && <div className="text-xs text-sky-400">Đang nhận diện nhà cung cấp email...</div>}

        {detected && !detecting && (
          <div
            className={`text-xs rounded px-3 py-2 border ${
              detected.provider === 'google'
                ? 'bg-amber-950 text-amber-200 border-amber-900'
                : 'bg-neutral-800/60 text-neutral-300 border-neutral-700'
            }`}
          >
            <div className="font-medium mb-0.5">Nhận diện: {detected.label}</div>
            <div>{detected.note}</div>
            {detected.provider === 'google' && (
              <button className="mt-2 underline" onClick={onUseGoogle}>
                Dùng "Đăng nhập Google" thay thế
              </button>
            )}
          </div>
        )}

        <div>
          <label className={label}>Mật khẩu</label>
          <input
            className={input}
            type="password"
            value={f.password}
            placeholder={initial ? '•••••••• (để trống nếu không đổi)' : 'Mật khẩu email hoặc Mật khẩu ứng dụng'}
            onChange={(e) => set('password', e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
          />
          <p className="text-xs text-neutral-500 mt-1">Tài khoản bật xác minh 2 bước thì phải dùng Mật khẩu ứng dụng (App Password).</p>
        </div>

        <button className="text-xs text-sky-400 hover:underline" onClick={() => setShowAdvanced((v) => !v)}>
          {showAdvanced ? '▾' : '▸'} Cấu hình máy chủ {f.host && !showAdvanced && <span className="text-neutral-500">({f.host}:{f.port})</span>}
        </button>

        {showAdvanced && (
          <div className="space-y-3 rounded border border-neutral-800 p-3">
            <div className="grid grid-cols-[1fr_90px] gap-3">
              <div>
                <label className={label}>Máy chủ SMTP</label>
                <input className={input} value={f.host} placeholder="smtp.congty.com" onChange={(e) => set('host', e.target.value)} />
              </div>
              <div>
                <label className={label}>Cổng</label>
                <input className={input} type="number" value={f.port} onChange={(e) => set('port', Number(e.target.value))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={label}>Bảo mật</label>
                <select className={input} value={f.secure ? 'ssl' : 'starttls'} onChange={(e) => setSecure(e.target.value === 'ssl')}>
                  <option value="ssl">SSL/TLS (thường cổng 465)</option>
                  <option value="starttls">STARTTLS (thường cổng 587)</option>
                </select>
              </div>
              <div>
                <label className={label}>Tên đăng nhập</label>
                <input
                  className={input}
                  value={f.username}
                  placeholder="mặc định = email"
                  onChange={(e) => set('username', e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        {error && <div className="text-sm text-red-300 bg-red-950 border border-red-900 rounded px-3 py-2">{error}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button className="px-4 py-2 rounded text-sm bg-neutral-800 hover:bg-neutral-700" onClick={onClose}>
            Huỷ
          </button>
          <button
            className="px-4 py-2 rounded text-sm bg-sky-600 hover:bg-sky-500 disabled:opacity-50"
            disabled={saving || detecting || !f.email.trim() || !f.host || (!f.password && !initial)}
            onClick={save}
          >
            {saving ? 'Đang kiểm tra kết nối...' : 'Kiểm tra & lưu'}
          </button>
        </div>
      </div>
    </div>
  );
}
