import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** false nếu chưa cấu hình .env.local → App hiển thị màn hình hướng dẫn thay vì crash */
export const isSupabaseConfigured = Boolean(url && anonKey);

export const supabase = createClient(url || 'http://localhost:54321', anonKey || 'missing-anon-key', {
  auth: {
    persistSession: true, // session lưu localStorage → mở app offline vẫn "đăng nhập"
    autoRefreshToken: true,
    detectSessionInUrl: true, // xử lý redirect từ Google OAuth / email confirm / reset password
    storageKey: 'tsp-auth',
  },
  realtime: { params: { eventsPerSecond: 5 } },
});
