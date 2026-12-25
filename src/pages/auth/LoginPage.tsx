import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { getErrorMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useOnline } from '@/hooks/useSystem';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { AuthLayout, GoogleIcon } from './AuthLayout';

export default function LoginPage() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const online = useOnline();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (session) return <Navigate to={from} replace />;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Email không hợp lệ');
    if (password.length < 6) return setError('Mật khẩu phải có ít nhất 6 ký tự');
    setLoading(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setLoading(false);
    if (err) return setError(getErrorMessage(err));
    navigate(from, { replace: true });
  };

  const google = async () => {
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (err) toast.error(getErrorMessage(err));
  };

  const forgot = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Nhập email của bạn trước, rồi bấm "Quên mật khẩu"');
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (err) setError(getErrorMessage(err));
    else toast.success('Đã gửi email đặt lại mật khẩu. Kiểm tra hộp thư nhé!');
  };

  return (
    <AuthLayout
      title="Chào mừng trở lại"
      subtitle="Đăng nhập để xem kế hoạch hôm nay"
      footer={
        <>
          Chưa có tài khoản?{' '}
          <Link to="/register" className="font-semibold text-primary">
            Đăng ký
          </Link>
        </>
      }
    >
      {!online && <p className="mb-4 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">Bạn đang offline. Cần có mạng để đăng nhập lần đầu.</p>}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Email">
          <Input type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ban@email.com" />
        </Field>
        <Field label="Mật khẩu">
          <div className="relative">
            <Input
              type={showPw ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="pr-11"
            />
            <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-1 top-1 p-2.5 text-muted-foreground" aria-label={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
              {showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>
        <div className="flex justify-end">
          <button type="button" onClick={forgot} className="text-xs font-medium text-primary">
            Quên mật khẩu?
          </button>
        </div>
        {error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</p>}
        <Button type="submit" className="w-full" size="lg" loading={loading} disabled={!online}>
          <Mail /> Đăng nhập
        </Button>
      </form>

      <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> hoặc <span className="h-px flex-1 bg-border" />
      </div>
      <Button variant="outline" className="w-full" size="lg" onClick={google} disabled={!online}>
        <GoogleIcon /> Tiếp tục với Google
      </Button>
    </AuthLayout>
  );
}
