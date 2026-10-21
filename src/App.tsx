import { useEffect, useMemo, useRef, useState } from 'react';
import type { Account, Progress, Settings, SettingsPatch, SmtpConfig, Template, UpdateStatus } from './types';
import { addMinutes, buildVars, errMsg, formatDate, leftoverVars, MISSING_HINT, parseEmails, render, todayIso } from './lib';
import SettingsModal from './components/SettingsModal';
import SmtpModal from './components/SmtpModal';
import TemplateEditor from './components/TemplateEditor';

const ADD_GOOGLE = '__add_google__';
const ADD_SMTP = '__add_smtp__';

/** Nhãn loại tài khoản hiện cạnh email. */
const accountKind = (a?: Account) =>
  !a ? '' : a.type === 'smtp' ? 'SMTP' : /@(gmail|googlemail)\.com$/i.test(a.email) ? 'Gmail cá nhân' : 'Google Workspace';

type Notice = { kind: 'ok' | 'err' | 'info'; text: string } | null;

/** Tô vàng các {{biến}} chưa có giá trị trong bản xem trước. */
function Highlight({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\{\{\s*\w+\s*\}\})/).map((part, i) =>
        i % 2 ? (
          <mark key={i} className="bg-amber-200 text-amber-900 rounded px-0.5">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

const STATUS_UI: Record<Progress['status'], { icon: string; cls: string }> = {
  pending: { icon: '•', cls: 'text-neutral-500' },
  sending: { icon: '…', cls: 'text-sky-400' },
  sent: { icon: '✓', cls: 'text-emerald-400' },
  error: { icon: '✕', cls: 'text-red-400' },
  cancelled: { icon: '–', cls: 'text-neutral-500' },
};

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [emailsText, setEmailsText] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('09:00');
  const [timeOverrides, setTimeOverrides] = useState<Record<string, string>>({});
  const [stepMin, setStepMin] = useState(30);
  const [previewTo, setPreviewTo] = useState('');
  const [tab, setTab] = useState<'preview' | 'edit'>('preview');
  const [draft, setDraft] = useState<Template | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [smtpModal, setSmtpModal] = useState<{ initial: SmtpConfig | null } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [notice, setNotice] = useState<Notice>(null);
  const loginSeq = useRef(0);
  const [update, setUpdate] = useState<UpdateStatus | null>(null);
  const [logo, setLogo] = useState('');

  useEffect(() => {
    window.api.getUpdate().then((u) => u && setUpdate(u));
    window.api.getLogo().then(setLogo);
    const offUpdate = window.api.onUpdate(setUpdate);
    window.api.getSettings().then((s) => {
      setSettings(s);
      setSelectedId(s.templates[0]?.id ?? '');
      setTime(s.defaultTime || '09:00');
    });
    const offProgress = window.api.onProgress((p) =>
      setProgress((list) => list.map((row, i) => (i === p.index ? p : row))),
    );
    const offExpired = window.api.onAuthExpired((email) => {
      window.api.getSettings().then(setSettings);
      setNotice({ kind: 'err', text: `Phiên đăng nhập ${email} đã hết hạn, hãy đăng nhập lại.` });
    });
    return () => {
      offProgress();
      offExpired();
      offUpdate();
    };
  }, []);

  const templates = settings?.templates ?? [];
  const saved = templates.find((t) => t.id === selectedId) ?? templates[0];
  const current = draft ?? saved;
  const dirty = !!draft && !!saved && JSON.stringify(draft) !== JSON.stringify(saved);

  const parsed = useMemo(() => parseEmails(emailsText), [emailsText]);

  // Giờ riêng từng ứng viên (key = email viết thường); không có thì dùng giờ chung.
  const timeFor = (email: string) => timeOverrides[email.toLowerCase()] ?? time;
  const multi = parsed.valid.length >= 2;
  // Ứng viên đang xem trước (bấm vào dòng trong danh sách giờ); mặc định người đầu tiên.
  const previewEmail = parsed.valid.find((e) => e.toLowerCase() === previewTo) ?? parsed.valid[0] ?? '';

  const preview = useMemo(() => {
    if (!settings || !current) return null;
    const vars = buildVars(current, settings, date, previewEmail ? timeFor(previewEmail) : time, previewEmail);
    const subject = render(current.subject, vars);
    const body = render(current.body, vars);
    // {{email}} luôn được điền lúc gửi theo từng người nên không tính là thiếu.
    const missing = leftoverVars(subject + '\n' + body).filter((k) => k !== 'email');
    return { subject, body, missing };
  }, [settings, current, date, time, previewEmail, timeOverrides]);

  if (!settings) return <div className="h-screen grid place-items-center text-neutral-500">Đang tải...</div>;

  const activeAccount = settings.accounts.find((a) => a.email === settings.activeEmail);

  // --- Hành động ---

  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      setNotice({ kind: 'err', text: errMsg(e) });
    }
  };

  // Bấm đăng nhập lần nữa khi lần trước còn treo (vd đóng tab Google) sẽ huỷ lần trước — chỉ lần mới nhất được cập nhật UI.
  const login = async () => {
    const seq = ++loginSeq.current;
    setLoggingIn(true);
    setNotice({ kind: 'info', text: 'Đã mở trình duyệt — chọn tài khoản Gmail (công ty hoặc cá nhân) và cấp quyền gửi mail.' });
    try {
      const s = await window.api.login();
      if (seq !== loginSeq.current) return;
      setSettings(s);
      setNotice({ kind: 'ok', text: `Đã đăng nhập ${s.activeEmail} — đang dùng tài khoản này để gửi.` });
    } catch (e) {
      if (seq === loginSeq.current) setNotice({ kind: 'err', text: errMsg(e) });
    } finally {
      if (seq === loginSeq.current) setLoggingIn(false);
    }
  };

  const switchAccount = (email: string) =>
    run(async () => {
      if (email === ADD_GOOGLE) return login();
      if (email === ADD_SMTP) return setSmtpModal({ initial: null });
      setSettings(await window.api.switchAccount(email));
    });

  const editSmtp = () =>
    run(async () => {
      const initial = await window.api.getSmtp(settings.activeEmail);
      if (initial) setSmtpModal({ initial });
    });

  const logout = () =>
    run(async () => {
      const email = settings.activeEmail;
      if (!confirm(`Đăng xuất ${email}?`)) return;
      const s = await window.api.logout(email);
      setSettings(s);
      setNotice({ kind: 'info', text: s.activeEmail ? `Đã đăng xuất ${email}. Chuyển sang gửi từ ${s.activeEmail}.` : `Đã đăng xuất ${email}.` });
    });

  const saveSettings = async (patch: SettingsPatch) => {
    try {
      setSettings(await window.api.saveSettings(patch));
      setNotice({ kind: 'ok', text: 'Đã lưu cài đặt.' });
    } catch (e) {
      setNotice({ kind: 'err', text: errMsg(e) });
      throw e;
    }
  };

  const confirmDiscard = () => !dirty || confirm('Mẫu đang sửa chưa lưu. Bỏ thay đổi?');

  const selectTemplate = (id: string) => {
    if (!confirmDiscard()) return;
    setSelectedId(id);
    setDraft(tab === 'edit' ? templates.find((t) => t.id === id) ?? null : null);
  };

  const switchTab = (next: 'preview' | 'edit') => {
    if (next === tab) return;
    if (next === 'edit') setDraft(saved ? { ...saved } : null);
    else {
      if (!confirmDiscard()) return;
      setDraft(null);
    }
    setTab(next);
  };

  const addTemplate = () =>
    run(async () => {
      if (!confirmDiscard()) return;
      const base = saved ?? { subject: '', body: '' };
      const t: Template = { id: `custom-${Date.now()}`, name: 'Bộ phận mới', subject: base.subject, body: base.body };
      setSettings(await window.api.saveTemplates([...templates, t]));
      setSelectedId(t.id);
      setDraft({ ...t });
      setTab('edit');
    });

  const saveTemplate = () =>
    run(async () => {
      if (!draft) return;
      const t = { ...draft, name: draft.name.trim() };
      setSettings(await window.api.saveTemplates(templates.map((x) => (x.id === t.id ? t : x))));
      setDraft({ ...t });
      setNotice({ kind: 'ok', text: `Đã lưu mẫu "${t.name}".` });
    });

  const deleteTemplate = () =>
    run(async () => {
      if (!saved || !confirm(`Xoá bộ phận "${saved.name}" và mẫu mail của nó?`)) return;
      const next = templates.filter((t) => t.id !== saved.id);
      setSettings(await window.api.saveTemplates(next));
      setSelectedId(next[0]?.id ?? '');
      setDraft(next[0] ? { ...next[0] } : null);
    });

  const resetTemplates = () =>
    run(async () => {
      if (!confirm('Khôi phục toàn bộ mẫu mặc định? Các mẫu đã sửa/thêm sẽ bị mất.')) return;
      const s = await window.api.resetTemplates();
      setSettings(s);
      setSelectedId(s.templates[0]?.id ?? '');
      setDraft(s.templates[0] ? { ...s.templates[0] } : null);
    });

  // --- Gửi ---

  const blockReason = !settings.loggedIn
    ? 'Chưa có tài khoản gửi'
    : !saved
      ? 'Chưa có bộ phận nào'
      : dirty
        ? 'Mẫu đang sửa chưa lưu'
        : parsed.valid.length === 0
          ? 'Chưa nhập email ứng viên'
          : parsed.invalid.length > 0
            ? 'Có email không hợp lệ'
            : !date
              ? 'Chưa chọn ngày phỏng vấn'
              : parsed.valid.some((e) => !timeFor(e))
                ? 'Có ứng viên chưa có giờ phỏng vấn'
                : preview && preview.missing.length > 0
                ? `Mail còn thiếu {{${preview.missing[0]}}}`
                : '';

  const doSend = () =>
    run(async () => {
      setConfirmOpen(false);
      if (!saved) return;
      const mails = parsed.valid.map((to) => {
        const vars = buildVars(saved, settings, date, timeFor(to), to);
        return { to, subject: render(saved.subject, vars), text: render(saved.body, vars) };
      });
      setProgress(mails.map((m, index) => ({ index, to: m.to, status: 'pending' })));
      setSending(true);
      setNotice(null);
      try {
        const results = await window.api.sendMails(mails);
        const failed = results.filter((r) => !r.ok);
        if (failed.length === 0) {
          setEmailsText('');
          setTimeOverrides({});
          setPreviewTo('');
          setNotice({ kind: 'ok', text: `Đã gửi xong ${results.length} mail bộ phận ${saved.name}.` });
        } else {
          // Giữ lại email lỗi trong ô nhập để bấm gửi lại.
          setEmailsText(failed.map((r) => r.to).join('\n'));
          setNotice({
            kind: 'err',
            text: `Gửi được ${results.length - failed.length}/${results.length}. Email lỗi đã được giữ lại trong ô nhập để gửi lại.`,
          });
        }
      } finally {
        setSending(false);
      }
    });

  /** Xếp giờ lần lượt từ giờ chung, mỗi người cách nhau stepMin phút. */
  const scheduleTimes = () =>
    setTimeOverrides(Object.fromEntries(parsed.valid.map((e, i) => [e.toLowerCase(), addMinutes(time, i * stepMin)])));
  const setTimeOf = (email: string, v: string) => setTimeOverrides((o) => ({ ...o, [email.toLowerCase()]: v }));
  const sameTimeForAll = parsed.valid.every((e) => timeFor(e) === time);

  const { ngay, thu } = formatDate(date);
  const pastDate = !!date && date < todayIso();
  const sentCount = progress.filter((p) => p.status === 'sent').length;

  const field = 'w-full rounded bg-neutral-900 border border-neutral-700 px-3 py-2 text-sm outline-none focus:border-sky-500';
  const label = 'block text-xs font-medium text-neutral-400 mb-1.5 uppercase tracking-wide';

  return (
    <div className="h-screen flex flex-col">
      {/* Header */}
      <header className="h-14 shrink-0 flex items-center gap-4 px-5 border-b border-neutral-800 bg-neutral-900/60">
        <div className="font-semibold">
          Email Tuyển Dụng By 4 <span className="text-xs text-neutral-500 font-normal">v{__APP_VERSION__} · {__BUILD_DATE__}</span>
        </div>
        <div className="flex-1" />
        {settings.loggedIn ? (
          <div className="flex items-center gap-3 text-sm">
            <span className="text-neutral-500">Gửi từ:</span>
            <select
              className="rounded bg-neutral-900 border border-neutral-700 px-2 py-1 outline-none focus:border-sky-500"
              value={settings.activeEmail}
              disabled={sending}
              onChange={(e) => switchAccount(e.target.value)}
            >
              {settings.accounts.map((a) => (
                <option key={a.email} value={a.email}>
                  {a.email} ({accountKind(a)})
                </option>
              ))}
              <option value={ADD_GOOGLE}>+ Thêm tài khoản Google (Gmail / Workspace)...</option>
              <option value={ADD_SMTP}>+ Thêm email khác (SMTP)...</option>
            </select>
            {activeAccount?.type === 'smtp' && (
              <button className="text-neutral-400 hover:text-neutral-100" disabled={sending} onClick={editSmtp}>
                Sửa
              </button>
            )}
            {loggingIn && <span className="text-sky-400">Đang chờ đăng nhập...</span>}
            <button className="text-red-400 hover:text-red-300" disabled={sending} onClick={logout}>
              Đăng xuất
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              className="px-4 py-1.5 rounded bg-white text-neutral-900 text-sm font-medium hover:bg-neutral-200"
              onClick={login}
              title="Gmail cá nhân hoặc email công ty chạy trên Google Workspace"
            >
              {loggingIn ? 'Đang chờ đăng nhập... (bấm để thử lại)' : 'Đăng nhập Google'}
            </button>
            <button
              className="px-4 py-1.5 rounded bg-neutral-800 text-sm font-medium hover:bg-neutral-700"
              onClick={() => setSmtpModal({ initial: null })}
              title="Email công ty ở Zoho, Microsoft 365, Yahoo, mail hosting..."
            >
              Email khác (SMTP)
            </button>
          </div>
        )}
        <button className="text-sm text-neutral-400 hover:text-neutral-100" onClick={() => setShowSettings(true)}>
          ⚙ Cài đặt
        </button>
      </header>

      {update && (
        <div className="px-5 py-2 text-sm flex items-center gap-3 bg-violet-950 text-violet-200 border-b border-violet-900">
          {update.state === 'downloading' ? (
            <span>Đang tải bản mới v{update.version}...</span>
          ) : (
            <>
              <span className="flex-1">Bản mới v{update.version} đã sẵn sàng — sẽ tự cài khi tắt app, hoặc cập nhật ngay:</span>
              <button
                className="px-3 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-50"
                disabled={sending}
                onClick={() => run(() => window.api.installUpdate())}
              >
                Khởi động lại & cập nhật
              </button>
            </>
          )}
        </div>
      )}
      {settings.accounts.length === 0 && (
        <div className="px-5 py-2 text-sm bg-amber-950 text-amber-200 border-b border-amber-900">
          Chưa có tài khoản gửi. Email Google (Gmail / Workspace): bấm <b>Đăng nhập Google</b>
          {!settings.clientId && (
            <>
              {' '}(cần nhập Client ID trong{' '}
              <button className="underline" onClick={() => setShowSettings(true)}>
                Cài đặt
              </button>
              )
            </>
          )}
          . Email công ty khác (Zoho, Microsoft 365, hosting...): bấm <b>Email khác (SMTP)</b>.
        </div>
      )}
      {notice && (
        <div
          className={`px-5 py-2 text-sm flex items-center border-b ${
            notice.kind === 'ok'
              ? 'bg-emerald-950 text-emerald-200 border-emerald-900'
              : notice.kind === 'err'
                ? 'bg-red-950 text-red-200 border-red-900'
                : 'bg-sky-950 text-sky-200 border-sky-900'
          }`}
        >
          <span className="flex-1">{notice.text}</span>
          <button className="opacity-60 hover:opacity-100" onClick={() => setNotice(null)}>
            ✕
          </button>
        </div>
      )}

      <main className="flex-1 min-h-0 grid grid-cols-[400px_1fr]">
        {/* Cột trái: nhập liệu */}
        <aside className="border-r border-neutral-800 p-5 flex flex-col gap-5 min-h-0 overflow-auto">
          <div>
            <label className={label}>Bộ phận cần tuyển</label>
            <div className="flex gap-2">
              <select className={field} value={saved?.id ?? ''} disabled={sending} onChange={(e) => selectTemplate(e.target.value)}>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <button
                className="shrink-0 px-3 rounded bg-neutral-800 hover:bg-neutral-700 text-sm"
                title="Thêm bộ phận"
                disabled={sending}
                onClick={addTemplate}
              >
                + Thêm
              </button>
            </div>
          </div>

          <div>
            <label className={label}>Email ứng viên</label>
            <textarea
              className={`${field} h-36 resize-y font-mono`}
              placeholder={'Mỗi dòng 1 email, hoặc ngăn cách bằng dấu phẩy\nvd: a@gmail.com, b@gmail.com'}
              value={emailsText}
              disabled={sending}
              onChange={(e) => setEmailsText(e.target.value)}
              spellCheck={false}
            />
            <div className="mt-1.5 text-xs space-y-1">
              <div className="text-neutral-400">
                <span className="text-emerald-400 font-medium">{parsed.valid.length}</span> email hợp lệ
                {parsed.duplicates > 0 && <span className="text-neutral-500"> · bỏ {parsed.duplicates} email trùng</span>}
              </div>
              {parsed.invalid.length > 0 && (
                <div className="text-red-400">Không hợp lệ: {parsed.invalid.join(', ')}</div>
              )}
            </div>
          </div>

          <div>
            <label className={label}>Ngày phỏng vấn {multi && <span className="normal-case">· giờ chung</span>}</label>
            <div className="grid grid-cols-[1fr_120px] gap-2">
              <input className={field} type="date" value={date} disabled={sending} onChange={(e) => setDate(e.target.value)} />
              <input
                className={field}
                type="time"
                value={time}
                title={multi ? 'Giờ chung — ứng viên chưa đặt giờ riêng sẽ dùng giờ này' : ''}
                disabled={sending}
                onChange={(e) => setTime(e.target.value)}
              />
            </div>
            {date && (
              <div className={`mt-1.5 text-xs ${pastDate ? 'text-amber-400' : 'text-neutral-400'}`}>
                {thu}, {ngay} {sameTimeForAll ? `lúc ${time}` : '· giờ theo từng ứng viên'}
                {pastDate && ' — ngày đã qua!'}
              </div>
            )}

            {multi && (
              <div className="mt-3 rounded border border-neutral-800 bg-neutral-900/40">
                <div className="px-3 py-2 border-b border-neutral-800 text-xs space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-neutral-400 font-medium flex-1">Giờ từng ứng viên</span>
                    <button
                      className="px-2 py-0.5 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40"
                      disabled={sending || sameTimeForAll}
                      title="Đặt tất cả về giờ chung"
                      onClick={() => setTimeOverrides({})}
                    >
                      Cùng giờ chung
                    </button>
                  </div>
                  <div className="flex items-center gap-2 text-neutral-500">
                    <button
                      className="px-2 py-0.5 rounded bg-sky-800 hover:bg-sky-700 text-sky-100"
                      disabled={sending}
                      title={`Xếp lần lượt từ ${time}, mỗi người cách nhau ${stepMin} phút`}
                      onClick={scheduleTimes}
                    >
                      Xếp lần lượt từ {time}
                    </button>
                    <span>cách nhau</span>
                    <input
                      className="w-12 rounded bg-neutral-900 border border-neutral-700 px-1.5 py-0.5 text-center text-neutral-200 outline-none focus:border-sky-500"
                      type="number"
                      min={5}
                      step={5}
                      value={stepMin}
                      disabled={sending}
                      onChange={(e) => setStepMin(Math.max(0, Number(e.target.value) || 0))}
                    />
                    <span>phút</span>
                  </div>
                </div>
                <ul className="max-h-56 overflow-auto py-1">
                  {parsed.valid.map((e) => {
                    const active = e === previewEmail;
                    return (
                      <li
                        key={e}
                        className={`flex items-center gap-2 px-3 py-1 cursor-pointer ${active ? 'bg-sky-950/60' : 'hover:bg-neutral-800/50'}`}
                        title="Bấm để xem trước mail của ứng viên này"
                        onClick={() => setPreviewTo(e.toLowerCase())}
                      >
                        <span className={`flex-1 truncate font-mono text-xs ${active ? 'text-sky-300' : 'text-neutral-300'}`}>{e}</span>
                        <input
                          className="w-[104px] rounded bg-neutral-900 border border-neutral-700 px-2 py-1 text-xs outline-none focus:border-sky-500"
                          type="time"
                          value={timeFor(e)}
                          disabled={sending}
                          onClick={(ev) => ev.stopPropagation()}
                          onChange={(ev) => setTimeOf(e, ev.target.value)}
                        />
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          <div>
            {sending ? (
              <button className="w-full py-3 rounded bg-red-700 hover:bg-red-600 font-medium" onClick={() => window.api.cancelSend()}>
                Dừng gửi ({sentCount}/{progress.length})
              </button>
            ) : (
              <button
                className="w-full py-3 rounded bg-sky-600 hover:bg-sky-500 font-medium disabled:opacity-40 disabled:hover:bg-sky-600"
                disabled={!!blockReason}
                onClick={() => setConfirmOpen(true)}
              >
                Gửi {parsed.valid.length || ''} mail
              </button>
            )}
            {blockReason && !sending && <div className="mt-1.5 text-xs text-neutral-500 text-center">{blockReason}</div>}
          </div>

          {progress.length > 0 && (
            <div className="flex-1 min-h-[120px] rounded border border-neutral-800 bg-neutral-900/50 p-3 overflow-auto">
              <div className="text-xs text-neutral-400 mb-2">
                Tiến trình: {sentCount}/{progress.length} đã gửi
              </div>
              <ul className="space-y-1 text-sm font-mono">
                {progress.map((p) => (
                  <li key={p.index} className="flex gap-2">
                    <span className={`w-4 text-center ${STATUS_UI[p.status].cls}`}>{STATUS_UI[p.status].icon}</span>
                    <span className="truncate">{p.to}</span>
                    {p.error && <span className="text-red-400 text-xs truncate" title={p.error}>{p.error}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>

        {/* Cột phải: xem trước / sửa mẫu */}
        <section className="flex flex-col min-h-0 p-5 gap-4">
          <div className="flex items-center gap-1 border-b border-neutral-800">
            {(['preview', 'edit'] as const).map((t) => (
              <button
                key={t}
                className={`px-4 py-2 text-sm -mb-px border-b-2 ${
                  tab === t ? 'border-sky-500 text-neutral-100' : 'border-transparent text-neutral-500 hover:text-neutral-300'
                }`}
                disabled={sending}
                onClick={() => switchTab(t)}
              >
                {t === 'preview' ? 'Xem trước' : 'Sửa mẫu'}
                {t === 'edit' && dirty && <span className="text-amber-400"> •</span>}
              </button>
            ))}
          </div>

          {!current ? (
            <div className="text-neutral-500 text-sm">Chưa có bộ phận nào — bấm "+ Thêm".</div>
          ) : tab === 'edit' && draft ? (
            <TemplateEditor
              draft={draft}
              dirty={dirty}
              canDelete={templates.length > 1}
              onChange={setDraft}
              onSave={saveTemplate}
              onDiscard={() => saved && setDraft({ ...saved })}
              onDelete={deleteTemplate}
              onResetAll={resetTemplates}
            />
          ) : (
            preview && (
              <div className="flex flex-col min-h-0 gap-3">
                {preview.missing.length > 0 && (
                  <div className="text-sm rounded bg-amber-950 text-amber-200 border border-amber-900 px-3 py-2">
                    Còn thiếu:{' '}
                    {preview.missing.map((k) => `{{${k}}} → ${MISSING_HINT[k] ?? 'biến không xác định, sửa lại mẫu'}`).join(' · ')}
                  </div>
                )}
                <div className="text-sm space-y-1 text-neutral-400">
                  <div>
                    <span className="inline-block w-16 text-neutral-500">Từ:</span>
                    {settings.senderName} &lt;{settings.activeEmail || 'chưa đăng nhập'}&gt;
                  </div>
                  <div>
                    <span className="inline-block w-16 text-neutral-500">Đến:</span>
                    {previewEmail || '—'}
                    {multi && (
                      <span className="text-neutral-500">
                        {' '}
                        — đang xem {parsed.valid.indexOf(previewEmail) + 1}/{parsed.valid.length} thư (mỗi người 1 thư riêng, bấm tên bên trái để xem thư người khác)
                      </span>
                    )}
                  </div>
                  <div className="text-neutral-200">
                    <span className="inline-block w-16 text-neutral-500">Tiêu đề:</span>
                    <Highlight text={preview.subject} />
                  </div>
                </div>
                <div className="flex-1 min-h-0 overflow-auto rounded-lg bg-white text-neutral-800 p-6 text-[14px] leading-relaxed whitespace-pre-wrap shadow-inner">
                  <Highlight text={preview.body} />
                  {logo && <img src={logo} alt="Logo" className="block w-[200px] h-auto mt-5" />}
                </div>
              </div>
            )
          )}
        </section>
      </main>

      {confirmOpen && saved && (
        <div className="fixed inset-0 z-50 bg-black/70 grid place-items-center p-6" onMouseDown={() => setConfirmOpen(false)}>
          <div className="w-full max-w-md rounded-lg bg-neutral-900 border border-neutral-700 p-6 space-y-4" onMouseDown={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold">Xác nhận gửi mail</h2>
            <ul className="text-sm space-y-1.5 text-neutral-300">
              <li>Bộ phận: <b>{saved.name}</b></li>
              <li>Số ứng viên: <b>{parsed.valid.length}</b> (mỗi người 1 thư riêng)</li>
              <li>
                Phỏng vấn: <b>{thu}, {ngay}</b>
                {sameTimeForAll && (
                  <>
                    {' '}
                    lúc <b>{time}</b>
                  </>
                )}
              </li>
              <li>Gửi từ: <b>{settings.activeEmail}</b> ({accountKind(activeAccount)})</li>
            </ul>
            {!sameTimeForAll && (
              <div className="max-h-48 overflow-auto rounded border border-neutral-800 text-sm">
                {[...parsed.valid]
                  .sort((a, b) => timeFor(a).localeCompare(timeFor(b)))
                  .map((e) => (
                    <div key={e} className="flex justify-between gap-3 px-3 py-1 odd:bg-neutral-800/40">
                      <span className="truncate font-mono text-xs text-neutral-300">{e}</span>
                      <b className="tabular-nums">{timeFor(e)}</b>
                    </div>
                  ))}
              </div>
            )}
            {pastDate && <div className="text-sm text-amber-400">⚠ Ngày phỏng vấn đã qua — kiểm tra lại.</div>}
            <div className="flex justify-end gap-2">
              <button className="px-4 py-2 rounded text-sm bg-neutral-800 hover:bg-neutral-700" onClick={() => setConfirmOpen(false)}>
                Huỷ
              </button>
              <button className="px-4 py-2 rounded text-sm bg-sky-600 hover:bg-sky-500 font-medium" onClick={doSend} autoFocus>
                Gửi ngay
              </button>
            </div>
          </div>
        </div>
      )}

      {showSettings && <SettingsModal settings={settings} onSave={saveSettings} onClose={() => setShowSettings(false)} />}
      {smtpModal && (
        <SmtpModal
          initial={smtpModal.initial}
          onSaved={(s) => {
            setSettings(s);
            setNotice({ kind: 'ok', text: `Đã kết nối ${s.activeEmail} (SMTP) — đang dùng tài khoản này để gửi.` });
          }}
          onUseGoogle={() => {
            setSmtpModal(null);
            login();
          }}
          onClose={() => setSmtpModal(null)}
        />
      )}
    </div>
  );
}
