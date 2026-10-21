import type { Settings, Template } from './types';

const EMAIL_RE = /^[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[a-z]{2,}$/i;

/**
 * Tách danh sách email dán vào: ngăn cách bằng xuống dòng, dấu phẩy, chấm phẩy hoặc khoảng trắng.
 * Hỗ trợ dạng "Nguyễn Văn A <a@gmail.com>". Bỏ trùng (không phân biệt hoa thường).
 */
export function parseEmails(text: string): { valid: string[]; invalid: string[]; duplicates: number } {
  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  let duplicates = 0;

  for (const item of text.split(/[\n,;]+/)) {
    const bracket = item.match(/<([^>]+)>/);
    const tokens = bracket ? [bracket[1]] : item.split(/\s+/);
    for (const raw of tokens) {
      const t = raw.trim().replace(/^mailto:/i, '');
      if (!t) continue;
      if (!EMAIL_RE.test(t)) {
        invalid.push(t);
        continue;
      }
      const key = t.toLowerCase();
      if (seen.has(key)) {
        duplicates++;
        continue;
      }
      seen.add(key);
      valid.push(t);
    }
  }
  return { valid, invalid, duplicates };
}

const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

/** "2026-10-25" -> { ngay: "25/10/2026", thu: "Chủ nhật" } */
export function formatDate(iso: string): { ngay: string; thu: string } {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { ngay: '', thu: '' };
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return { ngay: `${m[3]}/${m[2]}/${m[1]}`, thu: WEEKDAYS[d.getDay()] };
}

export const VARIABLES: { key: string; label: string }[] = [
  { key: 'bo_phan', label: 'Tên bộ phận' },
  { key: 'ngay', label: 'Ngày PV (dd/mm/yyyy)' },
  { key: 'thu', label: 'Thứ trong tuần' },
  { key: 'gio', label: 'Giờ PV' },
  { key: 'email', label: 'Email ứng viên' },
  { key: 'cong_ty', label: 'Tên công ty' },
  { key: 'nguoi_gui', label: 'Tên người gửi' },
  { key: 'dia_chi', label: 'Địa chỉ PV' },
  { key: 'hotline', label: 'Hotline' },
];

/** Biến còn thiếu -> nhắc nhập ở đâu. */
export const MISSING_HINT: Record<string, string> = {
  ngay: 'chọn Ngày phỏng vấn',
  thu: 'chọn Ngày phỏng vấn',
  gio: 'chọn Giờ phỏng vấn',
  cong_ty: 'nhập Tên công ty trong Cài đặt',
  nguoi_gui: 'nhập Tên người gửi trong Cài đặt',
  dia_chi: 'nhập Địa chỉ phỏng vấn trong Cài đặt',
  hotline: 'nhập Hotline trong Cài đặt',
  email: 'nhập email ứng viên',
};

export function buildVars(
  t: Template,
  s: Settings,
  date: string,
  time: string,
  email: string,
): Record<string, string> {
  return {
    bo_phan: t.name,
    ...formatDate(date),
    gio: time,
    email,
    cong_ty: s.companyName,
    nguoi_gui: s.senderName,
    dia_chi: s.address,
    hotline: s.hotline,
  };
}

const VAR_RE = /\{\{\s*(\w+)\s*\}\}/g;

/** Thay {{biến}} bằng giá trị; biến rỗng/không biết giữ nguyên để người dùng thấy còn thiếu. */
export function render(text: string, vars: Record<string, string>): string {
  return text.replace(VAR_RE, (whole, key) => (vars[key] ? vars[key] : whole));
}

/** Các biến còn sót sau khi render (bỏ trùng). */
export function leftoverVars(text: string): string[] {
  return [...new Set([...text.matchAll(VAR_RE)].map((m) => m[1]))];
}

/** Lỗi từ ipcMain.handle có tiền tố "Error invoking remote method 'x': Error: " — bỏ đi cho dễ đọc. */
export function errMsg(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

export function todayIso(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "09:00" + 90 phút -> "10:30" (quá nửa đêm thì quay vòng). */
export function addMinutes(hhmm: string, minutes: number): string {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return hhmm;
  const total = (((+m[1] * 60 + +m[2] + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
