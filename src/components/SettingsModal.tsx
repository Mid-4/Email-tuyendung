import { useState } from 'react';
import type { Settings, SettingsPatch } from '../types';

const GUIDE_URL = 'https://console.cloud.google.com/auth/clients';

interface Props {
  settings: Settings;
  onSave(patch: SettingsPatch): Promise<void>;
  onClose(): void;
}

export default function SettingsModal({ settings, onSave, onClose }: Props) {
  const [f, setF] = useState<SettingsPatch>({
    clientId: settings.clientId,
    clientSecret: '',
    companyName: settings.companyName,
    senderName: settings.senderName,
    address: settings.address,
    hotline: settings.hotline,
    defaultTime: settings.defaultTime,
    delayMs: settings.delayMs,
  });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof SettingsPatch) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: k === 'delayMs' ? Number(e.target.value) : e.target.value });

  const save = async () => {
    setSaving(true);
    try {
      await onSave(f);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const input = 'w-full rounded bg-neutral-900 border border-neutral-700 px-3 py-2 text-sm outline-none focus:border-sky-500';
  const label = 'block text-xs text-neutral-400 mb-1';

  return (
    <div className="fixed inset-0 z-50 bg-black/70 grid place-items-center p-6" onMouseDown={onClose}>
      <div
        className="w-full max-w-xl max-h-full overflow-auto rounded-lg bg-neutral-900 border border-neutral-700 p-6 space-y-5"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold">Cài đặt</h2>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-sky-400">Kết nối Google (OAuth Desktop app)</h3>
            <button className="text-xs text-sky-400 hover:underline" onClick={() => window.api.openExternal(GUIDE_URL)}>
              Mở Google Cloud ↗
            </button>
          </div>
          <div>
            <label className={label}>Client ID</label>
            <input className={input} value={f.clientId} onChange={set('clientId')} placeholder="xxxx.apps.googleusercontent.com" />
          </div>
          <div>
            <label className={label}>Client Secret</label>
            <input
              className={input}
              type="password"
              value={f.clientSecret}
              onChange={set('clientSecret')}
              placeholder={settings.hasClientSecret ? '•••••••• (đã lưu — để trống nếu không đổi)' : 'GOCSPX-...'}
            />
          </div>
          <p className="text-xs text-neutral-500">Hướng dẫn tạo Client ID có trong README.md của app. Đổi Client ID sẽ phải đăng nhập lại.</p>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-sky-400">Thông tin chèn vào mail</h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Tên công ty {'{{cong_ty}}'}</label>
              <input className={input} value={f.companyName} onChange={set('companyName')} />
            </div>
            <div>
              <label className={label}>Tên người gửi {'{{nguoi_gui}}'}</label>
              <input className={input} value={f.senderName} onChange={set('senderName')} />
            </div>
          </div>
          <div>
            <label className={label}>Địa chỉ phỏng vấn {'{{dia_chi}}'}</label>
            <input className={input} value={f.address} onChange={set('address')} placeholder="Số nhà, đường, quận, thành phố" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={label}>Hotline {'{{hotline}}'}</label>
              <input className={input} value={f.hotline} onChange={set('hotline')} />
            </div>
            <div>
              <label className={label}>Giờ PV mặc định</label>
              <input className={input} type="time" value={f.defaultTime} onChange={set('defaultTime')} />
            </div>
            <div>
              <label className={label}>Nghỉ giữa mỗi mail (ms)</label>
              <input className={input} type="number" min={0} step={100} value={f.delayMs} onChange={set('delayMs')} />
            </div>
          </div>
        </section>

        <div className="flex justify-end gap-2 pt-2">
          <button className="px-4 py-2 rounded text-sm bg-neutral-800 hover:bg-neutral-700" onClick={onClose}>
            Huỷ
          </button>
          <button
            className="px-4 py-2 rounded text-sm bg-sky-600 hover:bg-sky-500 disabled:opacity-50"
            disabled={saving}
            onClick={save}
          >
            {saving ? 'Đang lưu...' : 'Lưu'}
          </button>
        </div>
      </div>
    </div>
  );
}
