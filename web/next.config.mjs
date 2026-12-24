const basePath = process.env.BASE_PATH ?? '';

export default {
  output: 'export',
  basePath,
  trailingSlash: true,
  // Bài học .md được import thành chuỗi, nhờ vậy dev server tự cập nhật khi sửa file.
  turbopack: { rules: { '*.md': { type: 'raw' } } },
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};
