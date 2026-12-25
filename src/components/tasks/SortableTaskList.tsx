// Danh sách task kéo-thả để sắp xếp thứ tự trong ngày (@dnd-kit).
// Kéo bằng tay cầm (⋮⋮) để không xung đột với vuốt ngang / nhấn giữ trên thẻ.
import { useEffect, useMemo, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import { haptic } from '@/lib/feedback';
import { cn } from '@/lib/utils';
import { useCategories, useSubTaskCounts } from '@/hooks/useTasks';
import { reorderTasks } from '@/services/taskRepo';
import type { TaskOccurrence } from '@/types';
import { TaskItem } from './TaskItem';

export function SortableTaskList({ items, sortable = true, showDate }: { items: TaskOccurrence[]; sortable?: boolean; showDate?: boolean }) {
  const subCounts = useSubTaskCounts();
  const categories = useCategories();
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const [localOrder, setLocalOrder] = useState<string[] | null>(null);

  // Dữ liệu thật đổi → bỏ thứ tự tạm
  useEffect(() => setLocalOrder(null), [items]);

  const ordered = useMemo(() => {
    if (!localOrder) return items;
    const map = new Map(items.map((i) => [i.key, i]));
    return localOrder.map((k) => map.get(k)).filter((x): x is TaskOccurrence => !!x);
  }, [items, localOrder]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const keys = ordered.map((o) => o.key);
    const next = arrayMove(keys, keys.indexOf(String(active.id)), keys.indexOf(String(over.id)));
    setLocalOrder(next);
    haptic.light();
    const map = new Map(ordered.map((o) => [o.key, o.task.id]));
    void reorderTasks([...new Set(next.map((k) => map.get(k)!))]);
  };

  const render = (occ: TaskOccurrence, handle?: ReactNode) => (
    <TaskItem
      occ={occ}
      subtasks={subCounts.get(occ.task.id)}
      category={occ.task.category_id ? catMap.get(occ.task.category_id) : undefined}
      dragHandle={handle}
      showDate={showDate}
    />
  );

  if (!sortable) {
    return (
      <div className="space-y-2">
        {ordered.map((occ) => (
          <div key={occ.key}>{render(occ)}</div>
        ))}
      </div>
    );
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ordered.map((o) => o.key)} strategy={verticalListSortingStrategy}>
        <div className="space-y-2">
          {ordered.map((occ) => (
            <SortableRow key={occ.key} id={occ.key}>
              {(handle) => render(occ, handle)}
            </SortableRow>
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({ id, children }: { id: string; children: (handle: ReactNode) => ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { onPointerDown: dndPointerDown, ...restListeners } = (listeners ?? {}) as Record<string, (e: any) => void>;
  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...restListeners}
      onPointerDown={(e: RPointerEvent) => {
        dndPointerDown?.(e);
        e.stopPropagation(); // không kích hoạt vuốt / nhấn giữ của thẻ
      }}
      onClick={(e) => e.stopPropagation()}
      aria-label="Kéo để sắp xếp"
      className="-mr-1 flex h-8 w-6 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground/50 active:cursor-grabbing"
    >
      <GripVertical className="size-4" />
    </button>
  );
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(isDragging && 'relative z-10 scale-[1.02] opacity-90 shadow-xl')}
    >
      {children(handle)}
    </div>
  );
}
