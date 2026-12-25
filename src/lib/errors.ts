// Chuẩn hoá thông báo lỗi (Supabase Auth / PostgREST / network) sang tiếng Việt

const MESSAGES: [RegExp, string][] = [
  [/invalid login credentials/i, 'Email hoặc mật khẩu không đúng.'],
  [/email not confirmed/i, 'Email chưa được xác nhận. Vui lòng kiểm tra hộp thư.'],
  [/user already registered|already been registered/i, 'Email này đã được đăng ký.'],
  [/password should be at least/i, 'Mật khẩu phải có ít nhất 6 ký tự.'],
  [/rate limit|too many requests/i, 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.'],
  [/jwt expired|invalid jwt|refresh token/i, 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'],
  [/permission denied for (table|schema)/i, 'Máy chủ chưa cấp quyền truy cập bảng dữ liệu (cần chạy file SQL 007).'],
  [/row-level security|permission denied|42501/i, 'Bạn không có quyền thực hiện thao tác này.'],
  [/failed to fetch|networkerror|network request failed|load failed/i, 'Không có kết nối mạng.'],
  [/payload too large|exceeded the maximum allowed size/i, 'File quá lớn (tối đa 10 MB).'],
  [/mime type .* is not supported/i, 'Định dạng file không được hỗ trợ.'],
];

export function getErrorMessage(err: unknown, fallback = 'Đã có lỗi xảy ra. Vui lòng thử lại.'): string {
  const raw =
    typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err
        ? String((err as { message: unknown }).message)
        : '';
  if (!raw) return fallback;
  for (const [re, msg] of MESSAGES) if (re.test(raw)) return msg;
  return raw;
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const msg = err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : '';
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(msg);
}
