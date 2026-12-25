// Chia sẻ 1 task cho người khác qua email (view / edit)
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { getErrorMessage } from '@/lib/errors';
import { useOnline } from '@/hooks/useSystem';
import { listTaskShares, removeTaskShare, shareTask } from '@/services/remote';
import type { SharePermission } from '@/types';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form';

export function ShareSection({ taskId, synced }: { taskId: string; synced: boolean }) {
  const online = useOnline();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [perm, setPerm] = useState<SharePermission>('view');
  const enabled = online && synced;

  const { data: shares = [] } = useQuery({ queryKey: ['task-shares', taskId], queryFn: () => listTaskShares(taskId), enabled });

  const add = useMutation({
    mutationFn: () => shareTask(taskId, email, perm),
    onSuccess: () => {
      toast.success(`Đã chia sẻ với ${email}`);
      setEmail('');
    },
    onError: (e) => toast.error(getErrorMessage(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ['task-shares', taskId] }),
  });

  const remove = useMutation({
    mutationFn: removeTaskShare,
    onError: (e) => toast.error(getErrorMessage(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ['task-shares', taskId] }),
  });

  const submit = () => {
    if (add.isPending) return;
    if (/^\S+@\S+\.\S+$/.test(email)) add.mutate();
    else toast.error('Email không hợp lệ');
  };

  return (
    <div className="space-y-2">
      <span className="text-sm font-medium">Chia sẻ</span>
      {!enabled ? (
        <p className="text-xs text-muted-foreground">Cần online và công việc đã đồng bộ để chia sẻ.</p>
      ) : (
        <>
          {/* Không dùng <form>: phần này nằm trong form của TaskSheet, submit sẽ lưu + đóng luôn sheet */}
          <div className="flex gap-2">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@ban-be.com" className="flex-1" onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                submit();
              }} />
            <Select value={perm} onChange={(e) => setPerm(e.target.value as SharePermission)} className="w-24">
              <option value="view">Xem</option>
              <option value="edit">Sửa</option>
            </Select>
            <Button onClick={submit} size="icon" loading={add.isPending} aria-label="Chia sẻ">
              {!add.isPending && <UserPlus />}
            </Button>
          </div>
          <ul className="space-y-1">
            {shares.map((s) => (
              <li key={s.id} className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-sm">
                <span className="truncate">
                  {s.profile?.display_name || s.profile?.email || 'Người dùng'}
                  <span className="ml-2 text-xs text-muted-foreground">{s.permission === 'edit' ? 'có thể sửa' : 'chỉ xem'}</span>
                </span>
                <button type="button" onClick={() => remove.mutate(s.id)} className="p-1 text-muted-foreground" aria-label="Thu hồi">
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
