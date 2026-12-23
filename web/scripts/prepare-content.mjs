// Quét ../content, sinh dữ liệu trang + mục lục + chỉ mục tìm kiếm, và copy ảnh sang public/.
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';

const ROOT = path.resolve('..', 'content');
const OUT = path.resolve('lib', 'generated');
const PUB = path.resolve('public');
const SKIP = /^(GENERATION-PLAN|STYLE-GUIDE|QUALITY-CHECKLIST)\.md$/i;
const DOC = /\.(md|markdown)$/i;
const CODE = /\.(ts|js|cs|go|sql|yml|yaml)$/i;
const ASSET = /\.(png|jpe?g|gif|webp|avif|svg|pdf)$/i;

const LABELS = {
  '01-fundamentals': 'Nền tảng', '02-languages': 'Ngôn ngữ', '03-frontend': 'Frontend',
  '04-backend': 'Backend', '05-database': 'Database', '06-architecture': 'Kiến trúc',
  '07-devops-cloud': 'DevOps & Cloud', '08-certification': 'Certification',
};

export const slugify = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd')
    .replace(/#/g, ' sharp ').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);

const pages = [];
const assets = {};
const used = new Set();
const unique = (s) => { let r = s, i = 2; while (used.has(r)) r = `${s}-${i++}`; used.add(r); return r; };
const NAMES = {
  dsa: 'Cấu trúc dữ liệu & giải thuật', git: 'Git', oop: 'OOP & SOLID', javascript: 'JavaScript', typescript: 'TypeScript', go: 'Go', csharp: 'C#',
  angular: 'Angular', react: 'React', nextjs: 'Next.js', rxjs: 'RxJS', 'html-css': 'HTML & CSS', 'performance-seo': 'Performance & SEO',
  'state-management': 'State management', interview: 'Phỏng vấn', 'interview-sql': 'SQL phỏng vấn', nestjs: 'NestJS',
  linux: 'Linux', networking: 'Networking', 'ci-cd': 'CI/CD', terraform: 'Terraform', monitoring: 'Monitoring', 'application-architecture': 'Kiến trúc ứng dụng', microservices: 'Microservices', 'api-design': 'API design', logging: 'Logging & Observability', nodejs: 'Node.js', auth: 'Authentication', streams: 'Stream', general: 'Tổng quan', sql: 'SQL', mongodb: 'MongoDB',
  redis: 'Redis', ddd: 'Domain-Driven Design', kafka: 'Kafka', mqtt: 'MQTT', diagram: 'Diagram', docker: 'Docker',
  kubernetes: 'Kubernetes', nginx: 'Nginx', ftps: 'FTPS', aws: 'AWS', 'kafka-study-pack': 'Kafka chuyên sâu',
  'postgres-study-pack': 'PostgreSQL chuyên sâu', 'aws-saa-study-pack': 'AWS SAA-C03', 'sql-practice-queries': 'Bài tập SQL',
};
const pretty = (d) => NAMES[d] ?? d.replace(/^\d+[-. ]+/, '').replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());

const collator = new Intl.Collator('vi', { numeric: true });

// Quy ước tên (xem README): kebab-case; bài viết có dạng NN-ten-bai.md.
const META = /^(README|GENERATION-PLAN|STYLE-GUIDE|QUALITY-CHECKLIST)\.md$/;
const isValidName = (rel) => {
  const parts = rel.split('/');
  const name = parts.pop();
  if (!parts.every((d) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(d))) return false;
  if (META.test(name)) return true;
  return DOC.test(name) ? /^\d\d-[a-z0-9]+(-[a-z0-9]+)*\.md$/.test(name) : /^[a-z0-9]+([-.][a-z0-9]+)*$/.test(name);
};

for (const file of walk(ROOT).sort(collator.compare)) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  const name = path.basename(file);
  if (!isValidName(rel)) console.warn(`tên chưa đúng quy ước: content/${rel}`);
  if (ASSET.test(name)) {
    const parts = rel.split('/');
    const ext = path.extname(name).toLowerCase();
    const url = [...parts.slice(0, -1).map(slugify), slugify(path.basename(name, path.extname(name))) + ext].join('/');
    assets[rel] = url;
    fs.mkdirSync(path.dirname(path.join(PUB, 'files', url)), { recursive: true });
    fs.copyFileSync(file, path.join(PUB, 'files', url));
    continue;
  }
  const isDoc = DOC.test(name);
  if (!isDoc && !CODE.test(name)) continue;

  const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  let data = {}, body = raw;
  if (isDoc) {
    try { ({ data, content: body } = matter(raw)); } catch { /* front matter hỏng: giữ nguyên */ }
  } else {
    body = '```' + path.extname(name).slice(1) + '\n' + raw + '\n```';
  }
  const h1 = isDoc && body.match(/^\s*#\s+(.+)$/m);
  const fileTitle = name.replace(isDoc ? DOC : /$^/, '');
  const title = String(data.title ?? (h1 ? h1[1] : fileTitle))
    .replace(/[*`\\]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim() || fileTitle;
  const parts = rel.replace(DOC, '').split('/');
  const slug = unique(parts.map(slugify).join('/'));
  pages.push({ rel, slug, title, hidden: SKIP.test(name), done: data.status === 'done', body, hasH1: /^\s*#\s/.test(body) });
}

const tree = [];
for (const p of pages.filter((x) => !x.hidden)) {
  const dirs = p.rel.split('/').slice(0, -1);
  let level = tree;
  dirs.forEach((d, i) => {
    let node = level.find((n) => n.dir === d);
    if (!node) level.push((node = { dir: d, title: (i === 0 && LABELS[d]) || pretty(d), children: [] }));
    level = node.children;
  });
  level.push({ title: p.title, slug: p.slug, done: p.done });
}

// Mục Certification gom theo khoá: mỗi khoá chứa trang lộ trình (nằm ngoài content/) và tài liệu đọc nếu có.
const certification = tree.find((n) => n.dir === '08-certification');
if (certification) {
  // `dir` phải giữ đúng tên thư mục tài liệu để breadcrumb của bài viết tìm ra tên.
  const COURSES = [
    { dir: 'aws-saa-study-pack', title: 'AWS SAA-C03', href: '/certification/aws-saa/' },
    { dir: 'istqb-ctfl', title: 'ISTQB CTFL v4.0', href: '/certification/istqb-ctfl/' },
    { dir: 'kafka-ccdak', title: 'Kafka CCDAK', href: '/certification/kafka-ccdak/' },
  ];
  const rest = certification.children.filter((n) => !COURSES.some((c) => c.dir === n.dir));
  certification.children = [
    ...COURSES.map(({ dir, title, href }) => ({
      dir,
      title,
      children: [
        { title: 'Lộ trình 3D & thi thử', href },
        ...(certification.children.find((n) => n.dir === dir)?.children ?? []),
      ],
    })),
    ...rest,
  ];
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'pages.json'), JSON.stringify(pages));
fs.writeFileSync(path.join(OUT, 'assets.json'), JSON.stringify(assets));
fs.writeFileSync(path.join(OUT, 'nav.json'), JSON.stringify(tree));
fs.writeFileSync(path.join(PUB, 'search-index.json'),
  JSON.stringify(pages.filter((p) => !p.hidden).map((p) => ({ t: p.title, s: p.slug, b: p.body.replace(/\s+/g, ' ') }))));
console.log(`content: ${pages.length} trang, ${Object.keys(assets).length} file đính kèm`);
