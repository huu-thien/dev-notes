// Web đã có nút Bài trước / Bài sau nên bỏ dòng điều hướng viết tay ở cuối bài (vẫn giữ trong file cho Obsidian, GitHub).
const LINK = /\[[^\]]*\]\(([^)\s]*)\)/g;
const LABEL = /(chương trước|chương sau|về đầu|bài trước|bài sau|bài tiếp theo|bài tiếp|tiếp theo|trước đó|bắt đầu lại|trước|sau|tiếp)(?=\s*:)/giu;
const TAIL = 12; // chỉ xét vài dòng cuối

/** Trả về phần còn giữ lại của dòng ('' nếu cả dòng là điều hướng), hoặc null nếu không phải dòng điều hướng. */
export function navLine(line) {
  const at = line.search(/(\*\*)?Liên quan/);
  const head = at < 0 ? line : line.slice(0, at);
  const urls = [...head.matchAll(LINK)].map((m) => m[1]);
  if (!urls.length || urls.some((u) => /^([a-z]+:|#)/i.test(u))) return null;
  const marked = /[←→⬅➡🔝]/u.test(head) || head.replace(LINK, '').match(LABEL);
  const rest = head.replace(LINK, '').replace(LABEL, '').replace(/[\s*|·:,.\-←→⬅➡🔝\uFE0F]/gu, '');
  if (!marked || rest) return null;
  return at < 0 ? '' : line.slice(at);
}

export function dropPager(body) {
  const lines = body.trimEnd().split('\n');
  let dropped = 0;
  for (let i = lines.length - 1; i >= Math.max(0, lines.length - TAIL); i--) {
    if (/^\s*(```|\|)/.test(lines[i])) break;
    const kept = navLine(lines[i]);
    if (kept === null) continue;
    lines[i] = kept;
    dropped++;
  }
  if (!dropped) return body;
  // Dọn đường kẻ và tiêu đề không còn nội dung bên dưới.
  while (lines.length && /^\s*(---+|#+\s*(Điều hướng|Tiếp theo|Đọc tiếp))?\s*$/i.test(lines.at(-1))) lines.pop();
  return lines.join('\n') + '\n';
}
