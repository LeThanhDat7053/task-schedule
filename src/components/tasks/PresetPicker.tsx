// Dãy nút bấm nhanh (việc mẫu / cơ sở). Chế độ sửa: bấm vào mục để xoá, gõ để thêm.
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { addPreset, MAX_PRESETS } from '@/lib/presets';
import { cn } from '@/lib/utils';

interface Props {
  items: string[];
  onItemsChange: (items: string[]) => void;
  editing: boolean;
  selected?: string[];
  onPick?: (item: string) => void;
  maxLength: number;
  placeholder: string;
}

const chip = 'inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-left text-sm font-medium transition active:scale-95';

export function PresetPicker({ items, onItemsChange, editing, selected = [], onPick, maxLength, placeholder }: Props) {
  const [text, setText] = useState('');
  const add = () => {
    onItemsChange(addPreset(items, text, maxLength));
    setText('');
  };

  return (
    <div className="flex flex-wrap gap-2">
      {items.map((x) =>
        editing ? (
          <button key={x} type="button" aria-label={`Xoá ${x}`} onClick={() => onItemsChange(items.filter((i) => i !== x))} className={cn(chip, 'bg-card')}>
            <span className="min-w-0 break-words">{x}</span>
            <X className="size-4 shrink-0 text-destructive" />
          </button>
        ) : (
          <button
            key={x}
            type="button"
            aria-pressed={selected.includes(x)}
            onClick={() => onPick?.(x)}
            className={cn(chip, selected.includes(x) ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-accent')}
          >
            <span className="min-w-0 break-words">{x}</span>
          </button>
        ),
      )}
      {!editing && items.length === 0 && <p className="text-sm text-muted-foreground">Chưa có mục nào. Bấm “Sửa” để thêm.</p>}
      {editing && items.length < MAX_PRESETS && (
        <span className="flex h-10 min-w-36 flex-1 items-center rounded-xl border border-dashed bg-card pl-3.5 focus-within:border-ring">
          <input
            value={text}
            maxLength={maxLength}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault(); // không gửi form bên ngoài
              add();
            }}
            placeholder={placeholder}
            aria-label={placeholder}
            className="h-full w-0 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-sm placeholder:text-muted-foreground"
          />
          <button type="button" onClick={add} disabled={!text.trim()} aria-label="Thêm vào danh sách" className="flex h-full w-10 items-center justify-center text-primary disabled:opacity-40">
            <Plus className="size-5" />
          </button>
        </span>
      )}
    </div>
  );
}
