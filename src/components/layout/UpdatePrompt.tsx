// Đăng ký Service Worker + hỏi người dùng khi có phiên bản mới
import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { toast } from 'sonner';
import { toastIcons } from '@/components/ui/toaster';

export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Kiểm tra bản cập nhật mỗi giờ
      if (reg) setInterval(() => void reg.update(), 60 * 60 * 1000);
    },
    onRegisterError(err) {
      console.error('SW registration error', err);
    },
  });

  useEffect(() => {
    if (offlineReady) {
      toast.success('Ứng dụng đã sẵn sàng dùng offline');
      setOfflineReady(false);
    }
  }, [offlineReady, setOfflineReady]);

  useEffect(() => {
    if (!needRefresh) return;
    toast('Có phiên bản mới', {
      icon: toastIcons.update,
      description: 'Cập nhật để dùng tính năng mới nhất.',
      duration: Infinity,
      classNames: { content: 'min-w-[75%]!' }, // đẩy 2 nút xuống hàng riêng
      action: { label: 'Cập nhật', onClick: () => void updateServiceWorker(true) },
      cancel: { label: 'Để sau', onClick: () => setNeedRefresh(false) },
    });
  }, [needRefresh, setNeedRefresh, updateServiceWorker]);

  return null;
}
