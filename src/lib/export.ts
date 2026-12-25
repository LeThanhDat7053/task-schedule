// Xuất dữ liệu: CSV (mở bằng Excel, có BOM UTF-8 để giữ tiếng Việt), JSON backup,
// và PDF qua hộp thoại in của trình duyệt (chọn "Lưu dưới dạng PDF") — cách này
// hiển thị tiếng Việt chuẩn mà không cần nhúng font.
import { format, parseISO } from 'date-fns';
import { describeRecurrence } from './recurrence';
import { PRIORITY_META, STATUS_META } from './utils';
import type { Category, Task } from '@/types';

function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fmt = (iso: string | null, pattern = 'dd/MM/yyyy HH:mm') => (iso ? format(parseISO(iso), pattern) : '');

function rows(tasks: Task[], categories: Category[]) {
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  return tasks
    .filter((t) => !t.deleted_at)
    .sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? ''))
    .map((t) => ({
      'Tiêu đề': t.title,
      'Mô tả': t.description ?? '',
      'Bắt đầu': t.all_day ? fmt(t.start_time, 'dd/MM/yyyy') + ' (cả ngày)' : fmt(t.start_time),
      'Kết thúc': fmt(t.end_time),
      'Ưu tiên': PRIORITY_META[t.priority].label,
      'Trạng thái': STATUS_META[t.status].label,
      'Lặp lại': t.is_recurring ? describeRecurrence(t.recurrence_rule) : '',
      'Danh mục': t.category_id ? (cat.get(t.category_id) ?? '') : '',
      Tags: t.tags.join(', '),
      'Nhắc trước (phút)': t.notify_enabled ? String(t.notify_before) : '',
      'Hoàn thành lúc': fmt(t.completed_at),
    }));
}

export function exportCSV(tasks: Task[], categories: Category[]) {
  const data = rows(tasks, categories);
  if (!data.length) throw new Error('Không có dữ liệu để xuất');
  const headers = Object.keys(data[0]);
  const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const csv = [headers.join(','), ...data.map((r) => headers.map((h) => esc(String(r[h as keyof typeof r]))).join(','))].join('\r\n');
  download(`lich-viec-${format(new Date(), 'yyyyMMdd-HHmm')}.csv`, '\uFEFF' + csv, 'text/csv;charset=utf-8');
}

export function exportJSON(tasks: Task[], categories: Category[]) {
  download(
    `lich-viec-backup-${format(new Date(), 'yyyyMMdd-HHmm')}.json`,
    JSON.stringify({ exported_at: new Date().toISOString(), tasks, categories }, null, 2),
    'application/json',
  );
}

export function exportPDF(tasks: Task[], categories: Category[], title = 'Báo cáo công việc') {
  const data = rows(tasks, categories);
  if (!data.length) throw new Error('Không có dữ liệu để xuất');
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => entities[c] ?? c);
  const cols = ['Tiêu đề', 'Bắt đầu', 'Kết thúc', 'Ưu tiên', 'Trạng thái', 'Lặp lại', 'Tags'] as const;
  const done = tasks.filter((t) => t.status === 'done' && !t.deleted_at).length;

  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  body{font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;margin:24px;color:#0f172a}
  h1{font-size:20px;margin:0 0 4px} p{color:#64748b;margin:0 0 16px;font-size:12px}
  table{width:100%;border-collapse:collapse;font-size:11px}
  th,td{border:1px solid #e2e8f0;padding:6px 8px;text-align:left;vertical-align:top}
  th{background:#eef2ff} tr:nth-child(even) td{background:#f8fafc}
  @media print{body{margin:0}}
</style></head><body>
<h1>${esc(title)}</h1>
<p>Xuất lúc ${format(new Date(), 'HH:mm dd/MM/yyyy')} • ${data.length} công việc • ${done} đã hoàn thành</p>
<table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>
${data.map((r) => `<tr>${cols.map((c) => `<td>${esc(r[c])}</td>`).join('')}</tr>`).join('\n')}
</tbody></table>
<script>window.onload=()=>{setTimeout(()=>window.print(),300)}</script>
</body></html>`;

  const w = window.open('', '_blank');
  if (!w) throw new Error('Trình duyệt đã chặn cửa sổ bật lên. Hãy cho phép popup để xuất PDF.');
  w.document.open();
  w.document.write(html);
  w.document.close();
}
