// Checklist (sub-tasks) bên trong task.
// - Task đã tồn tại: đọc/ghi trực tiếp IndexedDB (đồng bộ như task).
// - Task mới (chưa lưu): giữ danh sách tạm, tạo sau khi lưu task.
import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { haptic } from '@/lib/feedback';
import { cn } from '@/lib/utils';
import { useSubTasks } from '@/hooks/useTasks';
import { addSubTask, deleteSubTask, updateSubTask } from '@/services/taskRepo';

interface Props {
  taskId: string | null;
  draft: string[];
  onDraftChange: (v: string[]) => void;
}

export function SubtaskEditor({ taskId, draft, onDraftChange }: Props) {
  const items = useSubTasks(taskId);
  const [text, setText] = useState('');

  const add = async () => {
    const t = text.trim();
    if (!t) return;
    if (taskId) await addSubTask(taskId, t);
    else onDraftChange([...draft, t]);
    setText('');
  };

  const done = taskId ? items.filter((i) => i.is_done).length : 0;
  const total = taskId ? items.length : draft.length;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Checklist</span>
        {total > 0 && (
          <span className="text-xs text-muted-foreground">
            {taskId ? `${done}/${total}` : total}
          </span>
        )}
      </div>
      {taskId && total > 0 && (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-success transition-all" style={{ width: `${(done / total) * 100}%` }} />
        </div>
      )}

      <ul className="space-y-1">
        {taskId
          ? items.map((s) => (
              <li key={s.id} className="group flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-muted/60">
                <button
                  type="button"
                  onClick={() => {
                    if (!s.is_done) haptic.light();
                    void updateSubTask(s.id, { is_done: !s.is_done });
                  }}
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-md border-2 transition',
                    s.is_done ? 'border-success bg-success text-white' : 'border-muted-foreground/40',
                  )}
                  aria-label={s.is_done ? 'Bỏ đánh dấu' : 'Đánh dấu xong'}
                >
                  {s.is_done && <Check className="size-3" strokeWidth={3} />}
                </button>
                <input
                  defaultValue={s.title}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v && v !== s.title) void updateSubTask(s.id, { title: v });
                  }}
                  className={cn('min-w-0 flex-1 bg-transparent text-sm outline-none', s.is_done && 'text-muted-foreground line-through')}
                />
                <button type="button" onClick={() => void deleteSubTask(s.id)} className="p-1 text-muted-foreground" aria-label="Xoá mục">
                  <X className="size-4" />
                </button>
              </li>
            ))
          : draft.map((t, i) => (
              <li key={i} className="flex items-center gap-2 px-1 py-1 text-sm">
                <span className="size-5 shrink-0 rounded-md border-2 border-muted-foreground/40" />
                <span className="flex-1">{t}</span>
                <button type="button" onClick={() => onDraftChange(draft.filter((_, j) => j !== i))} className="p-1 text-muted-foreground" aria-label="Xoá mục">
                  <X className="size-4" />
                </button>
              </li>
            ))}
      </ul>

      <div className="flex items-center gap-2 rounded-lg border border-dashed px-2">
        <Plus className="size-4 text-muted-foreground" />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void add();
            }
          }}
          placeholder="Thêm mục…"
          className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
        {text && (
          <button type="button" onClick={() => void add()} className="text-sm font-medium text-primary">
            Thêm
          </button>
        )}
      </div>
    </div>
  );
}
