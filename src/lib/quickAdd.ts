// =============================================================================
// Quick Add parser — hiểu câu tiếng Việt tự nhiên, ví dụ:
//   "Họp 9h sáng mai"                → Họp, ngày mai 09:00
//   "Gọi khách 14:30 thứ 6 !"        → ưu tiên cao, thứ 6 tới 14:30
//   "Tập gym 6h mỗi thứ 2, 4, 6"     → lặp hàng tuần T2/T4/T6
//   "Nộp báo cáo 25/12 chiều #work"  → 25/12 đầu ca chiều, tag "work"
//   "Trực phòng máy thứ 2 cả ngày"   → thứ 2, không đặt giờ (nhắc theo giờ làm việc)
//   "Uống thuốc 8h tối hàng ngày nhắc" → lặp hàng ngày, bật nhắc
// =============================================================================
import { addDays, startOfDay } from 'date-fns';
import type { Priority, RecurrenceRule } from '@/types';
import { DEFAULT_SHIFTS, toMinutes, type WorkShift } from './workTime';

export interface QuickAddResult {
  title: string;
  /** 00:00 của ngày đó nếu hasTime = false */
  start: Date | null;
  hasTime: boolean;
  recurrence: RecurrenceRule | null;
  priority: Priority | null;
  tags: string[];
  notify: boolean;
}

// Ranh giới "từ" hỗ trợ Unicode (\b của JS không hiểu chữ có dấu)
const B = '(?<![\\p{L}\\p{N}])';
const E = '(?![\\p{L}\\p{N}])';
const word = (src: string, flags = 'iu') => new RegExp(`${B}(?:${src})${E}`, flags);

const WEEKDAY_WORDS: Record<string, number> = {
  hai: 1, ba: 2, 'tư': 3, 'năm': 4, 'sáu': 5, 'bảy': 6,
};
// "t" viết tắt chỉ đi với số (t2, t6) để tránh nhầm "khám thai" = "t hai"
const DAY_TOKEN = '(?:thứ\\s*(?:[2-7]|hai|ba|tư|năm|sáu|bảy)|t[2-7]|cn|chủ\\s*nhật)';
const PERIOD_DEFAULT_HOUR: Record<string, number> = { sáng: 8, trưa: 12, chiều: 14, tối: 19, đêm: 22, am: 9, pm: 15 };

function tokenToWeekday(tok: string): number | null {
  const t = tok.toLowerCase().replace(/\s+/g, ' ').trim();
  if (t === 'cn' || t.startsWith('chủ')) return 0;
  const m = t.match(/^(?:thứ|t)\s*(.+)$/u);
  if (!m) return null;
  const v = m[1];
  if (/^[2-7]$/.test(v)) return Number(v) - 1;
  return WEEKDAY_WORDS[v] ?? null;
}

/**
 * `places`: tên các cơ sở — gõ "sự kiện CS2" (không cần #) cũng gắn đúng cơ sở.
 * `shifts`: giờ làm việc — "sáng" / "chiều" không kèm giờ thì lấy giờ đầu ca.
 */
export function parseQuickAdd(input: string, now: Date = new Date(), places: string[] = [], shifts: WorkShift[] = DEFAULT_SHIFTS): QuickAddResult {
  let text = ` ${input.trim()} `;
  const cut = (re: RegExp) => {
    text = text.replace(re, ' ');
  };

  // ---- Tags (#work) -------------------------------------------------------
  const tags: string[] = [];
  // Tên dài trước, để "CS1 mới" không bị hiểu thành "CS1"
  for (const p of [...places].sort((a, b) => b.length - a.length)) {
    const name = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const spoken = /^cs\s*(\d+)$/i.exec(p); // nói / gõ "cơ sở 2" = CS2
    const re = new RegExp(`(?:(?:${B}(?:ở|tại|và)\\s+)|,\\s*)?${B}#?(?:${name}${spoken ? `|cơ\\s+sở\\s+${spoken[1]}` : ''})${E}`, 'giu');
    text = text.replace(re, () => {
      if (!tags.includes(p)) tags.push(p);
      return ' ';
    });
  }
  text = text.replace(/#([\p{L}\p{N}_-]+)/gu, (_, t: string) => {
    tags.push(t.toLowerCase());
    return ' ';
  });

  // ---- Ưu tiên ------------------------------------------------------------
  let priority: Priority | null = null;
  if (/(^|\s)!{1,3}(?=\s|$)/.test(text) || word('gấp|khẩn|quan trọng').test(text) || tags.includes('gấp')) {
    priority = 'high';
  }
  cut(/(^|\s)!{1,3}(?=\s|$)/g);
  cut(word('gấp|khẩn', 'giu'));

  // ---- Nhắc ---------------------------------------------------------------
  let notify = false;
  const notifyRe = word('nhắc(?:\\s+(?:tôi|mình|em|anh))?|báo thức|remind(?: me)?', 'giu');
  if (notifyRe.test(text)) {
    notify = true;
    cut(word('nhắc(?:\\s+(?:tôi|mình|em|anh))?|báo thức|remind(?: me)?', 'giu'));
  }

  // "cả ngày" = không đặt giờ. Cắt trước phần ngày: "cả ngày mai" còn lại "mai"
  cut(word('(?:làm\\s+)?(?:cả|nguyên|suốt)\\s+ngày', 'giu'));

  // ---- Lặp lại ------------------------------------------------------------
  let recurrence: RecurrenceRule | null = null;
  const multiDayRe = new RegExp(
    `${B}(?:mỗi|hàng|hằng|every)\\s+(${DAY_TOKEN}(?:\\s*(?:,|và|&|-|\\s)\\s*(?:${DAY_TOKEN}|[2-7]))*)${E}`,
    'iu',
  );
  const md = text.match(multiDayRe);
  if (md) {
    const days = new Set<number>();
    for (const tok of md[1].match(new RegExp(DAY_TOKEN, 'giu')) ?? []) {
      const d = tokenToWeekday(tok);
      if (d !== null) days.add(d);
    }
    // "mỗi thứ 2, 4, 6" → các số đứng riêng sau dấu phẩy
    for (const n of md[1].replace(new RegExp(DAY_TOKEN, 'giu'), ' ').match(/[2-7]/g) ?? []) days.add(Number(n) - 1);
    recurrence = { freq: 'weekly', interval: 1, byWeekday: [...days].sort() };
    text = text.replace(md[0], ' ');
  } else if (word('(?:mỗi|hàng|hằng)\\s+ngày|every\\s*day|daily').test(text)) {
    recurrence = { freq: 'daily', interval: 1 };
    cut(word('(?:mỗi|hàng|hằng)\\s+ngày|every\\s*day|daily', 'giu'));
  } else if (word('(?:mỗi|hàng|hằng)\\s+tuần|weekly|every\\s+week').test(text)) {
    recurrence = { freq: 'weekly', interval: 1 };
    cut(word('(?:mỗi|hàng|hằng)\\s+tuần|weekly|every\\s+week', 'giu'));
  } else if (word('(?:mỗi|hàng|hằng)\\s+tháng|monthly|every\\s+month').test(text)) {
    recurrence = { freq: 'monthly', interval: 1 };
    cut(word('(?:mỗi|hàng|hằng)\\s+tháng|monthly|every\\s+month', 'giu'));
  } else if (word('ngày\\s+thường|các\\s+ngày\\s+trong\\s+tuần|weekdays').test(text)) {
    recurrence = { freq: 'weekly', interval: 1, byWeekday: [1, 2, 3, 4, 5] };
    cut(word('ngày\\s+thường|các\\s+ngày\\s+trong\\s+tuần|weekdays', 'giu'));
  }

  // ---- Ngày ---------------------------------------------------------------
  let day: Date | null = null;
  const today = startOfDay(now);

  const dm = text.match(/(?<![\d/])(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?(?![\d/])/);
  if (dm) {
    const d = Number(dm[1]);
    const m = Number(dm[2]);
    let y = dm[3] ? Number(dm[3]) : now.getFullYear();
    if (y < 100) y += 2000;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      day = new Date(y, m - 1, d);
      // "5/1" mà đã qua trong năm nay → hiểu là năm sau
      if (!dm[3] && day < today) day = new Date(y + 1, m - 1, d);
      text = text.replace(dm[0], ' ');
      cut(word('ngày', 'giu'));
    }
  }

  const relative: [string, number][] = [
    ['hôm\\s+nay|bữa\\s+nay|today', 0],
    ['ngày\\s+mai|mai|tomorrow', 1],
    ['ngày\\s+mốt|mốt|ngày\\s+kia', 2],
    ['hôm\\s+qua|yesterday', -1],
  ];
  if (!day) {
    for (const [src, offset] of relative) {
      const re = word(src);
      if (re.test(text)) {
        day = addDays(today, offset);
        text = text.replace(re, ' ');
        break;
      }
    }
  }
  // "nay" đứng sau buổi: "sáng nay", "chiều nay"
  if (!day && word('(?:sáng|trưa|chiều|tối|đêm)\\s+nay').test(text)) {
    day = today;
    text = text.replace(word('nay'), ' ');
  }

  if (!day) {
    const wd = text.match(new RegExp(`${B}(?:vào\\s+)?(${DAY_TOKEN})(\\s+(?:tuần\\s+)?(?:sau|tới))?${E}`, 'iu'));
    if (wd) {
      const target = tokenToWeekday(wd[1]);
      if (target !== null) {
        let diff = (target - today.getDay() + 7) % 7;
        if (wd[2]) diff += 7; // "thứ 6 tuần sau"
        day = addDays(today, diff);
        text = text.replace(wd[0], ' ');
      }
    }
  }

  // ---- Giờ ----------------------------------------------------------------
  let hour: number | null = null;
  let minute = 0;
  const periodRe = word('sáng|trưa|chiều|tối|đêm|am|pm');
  const pm = text.match(periodRe);
  const period = pm ? pm[0].toLowerCase() : null;

  const tm =
    text.match(/(?<![\p{L}\p{N}])(\d{1,2})\s*(?:h|g|giờ|:)\s*(\d{1,2}|rưỡi|kém\s*\d{1,2})?\s*(?:p|phút)?(?![\p{L}\p{N}])/iu) ??
    text.match(/(?<![\p{L}\p{N}])lúc\s+(\d{1,2})(?![\d:])/iu);
  if (tm) {
    const h = Number(tm[1]);
    const mPart = tm[2]?.toLowerCase();
    if (h <= 24) {
      hour = h;
      if (mPart === 'rưỡi') minute = 30;
      else if (mPart?.startsWith('kém')) {
        const k = Number(mPart.replace(/\D/g, ''));
        hour = (h + 23) % 24;
        minute = 60 - k;
      } else if (mPart) minute = Math.min(59, Number(mPart));
      text = text.replace(tm[0], ' ');
    }
  }

  if (period) {
    if (hour === null) {
      const morning = period === 'sáng';
      const shift = morning || period === 'chiều' ? shifts.find((s) => toMinutes(s.start) < 720 === morning) : undefined;
      const at = shift ? toMinutes(shift.start) : PERIOD_DEFAULT_HOUR[period] * 60;
      hour = Math.floor(at / 60);
      minute = at % 60;
    } else if ((period === 'chiều' || period === 'tối' || period === 'pm') && hour < 12) {
      hour += 12;
    } else if (period === 'trưa' && hour < 6) {
      hour += 12;
    } else if (period === 'đêm' && hour >= 6 && hour < 12) {
      hour += 12;
    } else if ((period === 'sáng' || period === 'am') && hour === 12) {
      hour = 0;
    }
    cut(periodRe);
  }
  cut(word('lúc|vào lúc', 'giu'));

  // ---- Kết hợp ------------------------------------------------------------
  let start: Date | null = null;
  const hasTime = hour !== null;
  if (day || hasTime || recurrence) {
    start = new Date(day ?? today);
    start.setHours(hour ?? 0, minute, 0, 0);
  }
  if (recurrence?.freq === 'weekly' && !recurrence.byWeekday?.length && start) {
    recurrence.byWeekday = [start.getDay()];
  }

  const title =
    text
      .replace(/\s{2,}/g, ' ')
      .replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '')
      .trim() || input.trim();

  return { title: title.charAt(0).toUpperCase() + title.slice(1), start, hasTime, recurrence, priority, tags, notify };
}
