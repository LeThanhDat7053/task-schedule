// =============================================================================
// Haptic feedback (Vibration API) + âm thanh báo (Web Audio, không cần file mp3)
// Lưu ý: iOS Safari KHÔNG hỗ trợ navigator.vibrate → hàm tự bỏ qua.
// =============================================================================

export const VIBRATION_PATTERNS = {
  none: [] as number[],
  short: [60],
  double: [200, 100, 200],
  long: [600],
  heartbeat: [120, 80, 120, 400, 120, 80, 120],
  alarm: [500, 200, 500, 200, 500, 200, 500],
} as const;
export type VibrationName = keyof typeof VIBRATION_PATTERNS;

export const SOUNDS = ['default', 'chime', 'bell', 'digital', 'none'] as const;
export type SoundName = (typeof SOUNDS)[number];

export const SOUND_LABELS: Record<SoundName, string> = {
  default: 'Mặc định',
  chime: 'Chuông gió',
  bell: 'Chuông',
  digital: 'Đồng hồ điện tử',
  none: 'Im lặng',
};

export const VIBRATION_LABELS: Record<VibrationName, string> = {
  none: 'Không rung',
  short: 'Ngắn',
  double: 'Hai lần',
  long: 'Dài',
  heartbeat: 'Nhịp tim',
  alarm: 'Báo thức',
};

export function vibrate(pattern: number | readonly number[]) {
  try {
    if ('vibrate' in navigator) navigator.vibrate(pattern as number | number[]);
  } catch {
    /* không hỗ trợ */
  }
}

/** Phản hồi xúc giác nhẹ cho các thao tác UI */
export const haptic = {
  light: () => vibrate(10),
  medium: () => vibrate(25),
  success: () => vibrate([15, 60, 30]),
  warning: () => vibrate([40, 60, 40]),
};

let ctx: AudioContext | null = null;
let volume = 1; // báo thức reo to hơn tin nhắn
function audio(): AudioContext | null {
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx ??= new Ctor();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(ac: AudioContext, freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.25) {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, ac.currentTime + start);
  gain.gain.linearRampToValueAtTime(Math.min(1, vol * volume), ac.currentTime + start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + start + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(ac.currentTime + start);
  osc.stop(ac.currentTime + start + dur + 0.05);
}

/** Phát âm thanh nhắc việc (chỉ khi app đang mở — trình duyệt không cho phép khi app đóng). */
export function playSound(name: SoundName) {
  if (name === 'none') return;
  const ac = audio();
  if (!ac) return;
  switch (name) {
    case 'chime':
      [1318, 1568, 2093].forEach((f, i) => tone(ac, f, i * 0.18, 0.9, 'sine', 0.2));
      break;
    case 'bell':
      tone(ac, 880, 0, 1.6, 'triangle', 0.3);
      tone(ac, 1760, 0, 1.0, 'sine', 0.1);
      tone(ac, 880, 0.8, 1.6, 'triangle', 0.3);
      break;
    case 'digital':
      for (let i = 0; i < 4; i++) {
        tone(ac, 2000, i * 0.25, 0.08, 'square', 0.12);
        tone(ac, 2000, i * 0.25 + 0.11, 0.08, 'square', 0.12);
      }
      break;
    default:
      tone(ac, 1000, 0, 0.18, 'sine');
      tone(ac, 1000, 0.25, 0.18, 'sine');
  }
}

/** Mở khoá âm thanh — gọi khi người dùng chạm vào trang. */
export function unlockAudio() {
  audio();
}

const RING_EVERY_MS = 2400;
const RING_MAX_MS = 2 * 60_000; // tự im sau 2 phút, màn hình báo thức vẫn còn

/** Reo + rung lặp lại. Trả về hàm dừng. "Im lặng" vẫn reo bằng tiếng đồng hồ, vì báo thức phải có tiếng. */
export function startAlarmSound(name: SoundName): () => void {
  const ring = () => {
    vibrate(VIBRATION_PATTERNS.alarm);
    if (audio()?.state !== 'running') return; // chưa được phép phát → không dồn tiếng lại
    volume = 2.5;
    playSound(name === 'none' ? 'digital' : name);
    volume = 1;
  };
  ring();
  const loop = setInterval(ring, RING_EVERY_MS);
  const limit = setTimeout(() => clearInterval(loop), RING_MAX_MS);
  return () => {
    clearInterval(loop);
    clearTimeout(limit);
    vibrate(0);
  };
}
