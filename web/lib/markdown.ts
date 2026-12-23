/** Đổi `![[anh.png]]` của Obsidian thành cú pháp markdown chuẩn (bỏ qua code block). */
export function obsidianEmbeds(md: string) {
  return md
    .split(/(```[\s\S]*?```)/)
    .map((chunk, i) =>
      i % 2 ? chunk : chunk.replace(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, (_, f) => `![](${encodeURI(f.trim())})`))
    .join('');
}

const TITLES: Record<string, string> = {
  note: 'Ghi chú', tip: 'Mẹo', warning: 'Cảnh báo', summary: 'Tóm tắt', question: 'Câu hỏi',
};

/** Callout kiểu Obsidian: `> [!warning] Tiêu đề`, thêm `-` sau `]` để thu gọn. */
export function remarkCallouts() {
  const visit = (node: any) => {
    node.children?.forEach(visit);
    if (node.type !== 'blockquote') return;
    const para = node.children[0];
    const text = para?.type === 'paragraph' ? para.children[0] : undefined;
    const m = text?.type === 'text' && /^\[!(\w+)\](-?)[ \t]*/.exec(text.value);
    if (!m) return;

    const type = m[1].toLowerCase();
    const folded = m[2] === '-';
    text.value = text.value.slice(m[0].length);

    // Dòng đầu tiên là tiêu đề, phần còn lại là nội dung.
    const title: any[] = [];
    const rest = [...para.children];
    while (rest.length) {
      const child = rest.shift();
      const nl = child.type === 'text' ? child.value.indexOf('\n') : -1;
      if (child.type === 'break') break;
      if (nl === -1) { title.push(child); continue; }
      title.push({ type: 'text', value: child.value.slice(0, nl) });
      rest.unshift({ type: 'text', value: child.value.slice(nl + 1) });
      break;
    }
    if (!title.some((c) => c.value !== '')) title.splice(0, title.length, { type: 'text', value: TITLES[type] ?? type });

    node.children = [
      { type: 'paragraph', data: { hName: folded ? 'summary' : 'p', hProperties: { className: ['callout-title'] } }, children: title },
      ...(rest.some((c) => c.value !== '') ? [{ type: 'paragraph', children: rest }] : []),
      ...node.children.slice(1),
    ];
    node.data = { hName: folded ? 'details' : 'div', hProperties: { className: ['callout', `callout-${type}`] } };
  };
  return visit;
}
