// Giữ user id hiện tại cho các service không phải React (repo, sync).
// AuthProvider cập nhật giá trị này mỗi khi trạng thái đăng nhập thay đổi.
let currentUserId: string | null = null;

export function setCurrentUserId(id: string | null) {
  currentUserId = id;
}

export function requireUserId(): string {
  if (!currentUserId) throw new Error('Bạn cần đăng nhập');
  return currentUserId;
}

export function getCurrentUserId() {
  return currentUserId;
}
