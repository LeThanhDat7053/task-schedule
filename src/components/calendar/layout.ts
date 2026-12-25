// Thuật toán xếp cột cho các sự kiện chồng giờ trong timeline (giống Google Calendar)
import type { TaskOccurrence } from '@/types';

export interface PositionedEvent {
  occ: TaskOccurrence;
  startMin: number; // phút tính từ 00:00 của ngày
  endMin: number;
  col: number;
  cols: number;
}

const MIN_DURATION = 30;
const DAY_MIN = 24 * 60;

export function minutesOfDay(d: Date) {
  return d.getHours() * 60 + d.getMinutes();
}

/** Nhận occurrence của 1 ngày; bỏ qua việc cả ngày / không có giờ. */
export function layoutDay(list: TaskOccurrence[], dayKey: string): PositionedEvent[] {
  const dayStart = new Date(`${dayKey}T00:00:00`).getTime();
  const dayEnd = dayStart + DAY_MIN * 60_000;

  const events: PositionedEvent[] = list
    .filter((o) => o.start && !o.task.all_day)
    .map((o) => {
      // Sự kiện kéo dài qua nhiều ngày: cắt theo ngày đang xem
      const s = Math.max(o.start!.getTime(), dayStart);
      const e = o.end ? Math.min(o.end.getTime(), dayEnd) : s + MIN_DURATION * 60_000;
      const startMin = Math.min(DAY_MIN - MIN_DURATION, Math.round((s - dayStart) / 60_000));
      const endMin = Math.min(DAY_MIN, Math.max(startMin + MIN_DURATION, Math.round((e - dayStart) / 60_000)));
      return { occ: o, startMin, endMin, col: 0, cols: 1 };
    })
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  // Gom thành cụm chồng nhau, mỗi cụm chia cột
  let cluster: PositionedEvent[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const colEnds: number[] = [];
    for (const ev of cluster) {
      let c = colEnds.findIndex((end) => end <= ev.startMin);
      if (c === -1) {
        c = colEnds.length;
        colEnds.push(ev.endMin);
      } else colEnds[c] = ev.endMin;
      ev.col = c;
    }
    for (const ev of cluster) ev.cols = colEnds.length;
    cluster = [];
  };

  for (const ev of events) {
    if (ev.startMin >= clusterEnd && cluster.length) flush();
    cluster.push(ev);
    clusterEnd = Math.max(clusterEnd, ev.endMin);
  }
  if (cluster.length) flush();
  return events;
}
