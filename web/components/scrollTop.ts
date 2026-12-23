const DURATION = 650;
let stop: (() => void) | undefined;

/**
 * Trượt êm lên đầu trang, chậm dần khi gần tới nơi.
 * Trang dài thì bắt đầu từ cách đầu trang hơn một màn hình: nội dung vừa đổi nên không thấy đoạn bỏ qua, mà đỡ chóng mặt.
 * `wait` (ms): đợi hoạt cảnh chuyển trang xong, cuộn cùng lúc sẽ bị khựng.
 */
export function scrollToTop(from = window.scrollY, wait = 0) {
  stop?.();
  const start = Math.min(from, innerHeight * 1.2);
  const jump = (y: number) => window.scrollTo({ top: y, behavior: 'instant' });
  if (start < 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) return jump(0);

  jump(start);
  let frame = 0;
  let began = 0;
  const tick = (now: number) => {
    began ||= now + wait;
    const t = Math.min(1, (now - began) / DURATION);
    if (t > 0) jump(start * (t < .5 ? 1 - 4 * t ** 3 : 4 * (1 - t) ** 3)); // nhanh dần rồi chậm dần
    if (t < 1) frame = requestAnimationFrame(tick);
    else stop?.();
  };
  // Bấm nút lùi giữa chừng: để trình duyệt tự đưa về chỗ cũ.
  const cancel = () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('popstate', cancel);
    stop = undefined;
  };
  stop = cancel;
  window.addEventListener('popstate', cancel);
  frame = requestAnimationFrame(tick);
}
