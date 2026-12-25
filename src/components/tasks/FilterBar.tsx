// Bộ lọc nhanh theo trạng thái / ưu tiên / tag / danh mục (dạng chip cuộn ngang)
import { SlidersHorizontal, X } from 'lucide-react';
import { hasActiveFilters } from '@/lib/recurrence';
import { cn, PRIORITY_META, STATUS_META } from '@/lib/utils';
import { useAllTags, useCategories } from '@/hooks/useTasks';
import { canonicalTag } from '@/lib/presets';
import { useSettings } from '@/stores/settingsStore';
import { useUIStore } from '@/stores/uiStore';
import { Chip } from '@/components/ui/misc';
import type { Priority, TaskStatus } from '@/types';

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

/** Nút mở / đóng bộ lọc, có số bộ lọc đang bật */
export function FilterButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const f = useUIStore((s) => s.filters);
  const count = f.statuses.length + f.priorities.length + f.tags.length + (f.categoryId ? 1 : 0);
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={count ? `Bộ lọc (${count} đang bật)` : 'Bộ lọc'}
      title="Bộ lọc"
      className={cn('relative flex size-9 items-center justify-center rounded-full transition-colors', open || count ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted')}
    >
      <SlidersHorizontal className="size-[1.125rem]" />
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">{count}</span>
      )}
    </button>
  );
}

export function FilterBar({ className }: { className?: string }) {
  const filters = useUIStore((s) => s.filters);
  const setFilters = useUIStore((s) => s.setFilters);
  const resetFilters = useUIStore((s) => s.resetFilters);
  const places = useSettings((s) => s.places);
  const used = useAllTags();
  const tags = [...places, ...used.filter((t) => !places.includes(canonicalTag(t, places)))]; // cơ sở luôn đứng đầu
  const categories = useCategories();
  const active = hasActiveFilters(filters);

  return (
    <div className={cn('no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1', className)}>
      {active && (
        <Chip onClick={resetFilters} className="border-destructive/40 text-destructive">
          <X className="size-3.5" /> Xoá lọc
        </Chip>
      )}
      {(Object.keys(STATUS_META) as TaskStatus[]).map((s) => (
        <Chip key={s} active={filters.statuses.includes(s)} onClick={() => setFilters({ statuses: toggle(filters.statuses, s) })}>
          {STATUS_META[s].label}
        </Chip>
      ))}
      <span className="mx-1 w-px shrink-0 bg-border" />
      {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
        <Chip key={p} active={filters.priorities.includes(p)} onClick={() => setFilters({ priorities: toggle(filters.priorities, p) })}>
          <span className={cn('size-2 rounded-full', PRIORITY_META[p].dot)} />
          {PRIORITY_META[p].label}
        </Chip>
      ))}
      {categories.length > 0 && <span className="mx-1 w-px shrink-0 bg-border" />}
      {categories.map((c) => (
        <Chip key={c.id} active={filters.categoryId === c.id} onClick={() => setFilters({ categoryId: filters.categoryId === c.id ? null : c.id })}>
          <span className="size-2 rounded-full" style={{ background: c.color }} />
          {c.name}
        </Chip>
      ))}
      {tags.length > 0 && <span className="mx-1 w-px shrink-0 bg-border" />}
      {tags.map((t) => (
        <Chip key={t} active={filters.tags.includes(t)} onClick={() => setFilters({ tags: toggle(filters.tags, t) })}>
          {places.includes(t) ? t : `#${t}`}
        </Chip>
      ))}
    </div>
  );
}
