// Thông báo trong app (toast): thẻ nền trung tính + ô icon màu theo loại
import type { ReactNode } from 'react';
import { Check, CircleX, Info, LoaderCircle, Sparkles, Trash2, TriangleAlert } from 'lucide-react';
import { Toaster } from 'sonner';
import { cn } from '@/lib/utils';
import type { ThemeMode } from '@/stores/settingsStore';

function IconTile({ className, children }: { className: string; children: ReactNode }) {
  return <span className={cn('flex size-9 items-center justify-center rounded-xl [&_svg]:size-[1.125rem]', className)}>{children}</span>;
}

export const toastIcons = {
  success: <IconTile className="bg-success/15 text-success"><Check strokeWidth={3} /></IconTile>,
  error: <IconTile className="bg-destructive/12 text-destructive"><CircleX /></IconTile>,
  warning: <IconTile className="bg-warning/20 text-amber-600 dark:text-warning"><TriangleAlert /></IconTile>,
  info: <IconTile className="bg-sky-500/12 text-sky-600 dark:text-sky-400"><Info /></IconTile>,
  loading: <IconTile className="bg-muted text-muted-foreground"><LoaderCircle className="animate-spin" /></IconTile>,
  deleted: <IconTile className="bg-muted text-muted-foreground"><Trash2 /></IconTile>,
  update: <IconTile className="bg-accent text-accent-foreground"><Sparkles /></IconTile>,
};

export function AppToaster({ theme }: { theme: ThemeMode }) {
  return (
    <Toaster
      position="top-center"
      theme={theme}
      gap={10}
      offset={{ top: 'calc(env(safe-area-inset-top) + 16px)' }}
      mobileOffset={{ top: 'calc(env(safe-area-inset-top) + 10px)', left: 12, right: 12 }}
      icons={toastIcons}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            'flex w-full flex-wrap items-center gap-x-3 gap-y-2.5 rounded-2xl border bg-popover p-3 font-sans text-popover-foreground shadow-lg shadow-black/10 sm:w-[23rem] dark:shadow-black/40',
          icon: 'shrink-0',
          content: 'min-w-[52%] flex-1',
          title: 'text-sm font-semibold leading-snug',
          description: 'mt-0.5 line-clamp-3 text-[13px] leading-snug text-muted-foreground',
          actionButton: 'h-8 shrink-0 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition active:scale-95',
          cancelButton: 'ml-auto h-8 shrink-0 rounded-lg bg-muted px-3 text-xs font-semibold text-foreground transition active:scale-95',
        },
      }}
    />
  );
}
