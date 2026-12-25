import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { getErrorMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useOnline } from '@/hooks/useSystem';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { AuthLayout } from './AuthLayout';

export default function RegisterPage() {
  const { session } = useAuth();
  const online = useOnline();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState<Partial<Record<keyof typeof form | 'form', string>>>({});
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (session) return <Navigate to="/" replace />;

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!form.name.trim()) errs.name = 'Nhập tên hiển thị';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) errs.email = 'Email không hợp lệ';
    if (form.password.length < 8) errs.password = 'Mật khẩu tối thiểu 8 ký tự';
    else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) errs.password = 'Mật khẩu nên có cả chữ và số';
    if (form.confirm !== form.password) errs.confirm = 'Mật khẩu nhập lại không khớp';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email: form.email.trim(),
      password: form.password,
      options: { data: { display_name: form.name.trim() }, emailRedirectTo: window.location.origin },
    });
    setLoading(false);
    if (error) return setErrors({ form: getErrorMessage(error) });
    // Nếu bật "Confirm email" trên Supabase → chưa có session, cần xác nhận email
    if (!data.session) setSentTo(form.email.trim());
  };

  if (sentTo) {
    return (
      <AuthLayout title="Kiểm tra email" footer={<Link to="/login" className="font-semibold text-primary">Quay lại đăng nhập</Link>}>
        <div className="flex flex-col items-center text-center">
          <MailCheck className="mb-3 size-12 text-primary" />
          <p className="text-sm">
            Chúng tôi đã gửi link xác nhận tới <b>{sentTo}</b>. Mở email và bấm link để kích hoạt tài khoản.
          </p>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Tạo tài khoản"
      subtitle="Lên kế hoạch mỗi ngày, mọi lúc mọi nơi"
      footer={
        <>
          Đã có tài khoản?{' '}
          <Link to="/login" className="font-semibold text-primary">Đăng nhập</Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Tên hiển thị" error={errors.name}>
          <Input autoComplete="name" value={form.name} onChange={set('name')} placeholder="Nguyễn Văn A" aria-invalid={!!errors.name} />
        </Field>
        <Field label="Email" error={errors.email}>
          <Input type="email" autoComplete="email" inputMode="email" value={form.email} onChange={set('email')} placeholder="ban@email.com" aria-invalid={!!errors.email} />
        </Field>
        <Field label="Mật khẩu" error={errors.password}>
          <Input type="password" autoComplete="new-password" value={form.password} onChange={set('password')} placeholder="Tối thiểu 8 ký tự" aria-invalid={!!errors.password} />
        </Field>
        <Field label="Nhập lại mật khẩu" error={errors.confirm}>
          <Input type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} aria-invalid={!!errors.confirm} />
        </Field>
        {errors.form && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" role="alert">{errors.form}</p>}
        <Button type="submit" className="w-full" size="lg" loading={loading} disabled={!online}>
          Đăng ký
        </Button>
      </form>
    </AuthLayout>
  );
}
