import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { getErrorMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { AuthLayout } from './AuthLayout';

/** Trang mở từ link "đặt lại mật khẩu" trong email */
export default function ResetPasswordPage() {
  const { session, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) return setError('Mật khẩu tối thiểu 8 ký tự');
    if (pw !== confirm) return setError('Mật khẩu nhập lại không khớp');
    setLoading(true);
    const { error: err } = await supabase.auth.updateUser({ password: pw });
    setLoading(false);
    if (err) return setError(getErrorMessage(err));
    toast.success('Đã đổi mật khẩu');
    navigate('/', { replace: true });
  };

  if (!authLoading && !session) {
    return (
      <AuthLayout title="Link không hợp lệ" footer={<Link to="/login" className="font-semibold text-primary">Về trang đăng nhập</Link>}>
        <p className="text-center text-sm text-muted-foreground">Link đặt lại mật khẩu đã hết hạn hoặc không hợp lệ. Hãy yêu cầu link mới.</p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Đặt mật khẩu mới">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Mật khẩu mới">
          <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </Field>
        <Field label="Nhập lại">
          <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" size="lg" loading={loading}>
          Lưu mật khẩu
        </Button>
      </form>
    </AuthLayout>
  );
}
