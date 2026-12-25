import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// Yêu cầu trình duyệt giữ dữ liệu IndexedDB lâu dài (không tự xoá khi thiếu dung lượng)
if (navigator.storage?.persist) {
  void navigator.storage.persisted().then((p) => {
    if (!p) void navigator.storage.persist();
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
