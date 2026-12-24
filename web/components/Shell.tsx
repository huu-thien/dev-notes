'use client';
import { ChevronRight, CloudRain, Fish, Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import nav from '@/lib/generated/nav.json';
import Backdrop from './Backdrop';
import { PageView, usePageTransition } from './PageTransition';
import Search from './Search';
import SidebarHandle from './SidebarHandle';
import { ThemeToggle } from './theme';
import { HOME_COLOR, TOPICS, topicOf } from './topics';

type Node = { title: string; dir?: string; slug?: string; href?: string; done?: boolean; children?: Node[] };

const contains = (node: Node, path: string): boolean =>
  node.href ? path.startsWith(node.href)
    : node.slug ? path === `/notes/${node.slug}/` : !!node.children?.some((c) => contains(c, path));

const leaves = (nodes: Node[]): Node[] => nodes.flatMap((n) => (n.children ? leaves(n.children) : n));
const DOCK = (nav as Node[]).map((t) => {
  const all = leaves(t.children!);
  const first = all.find((n) => n.href || n.done) ?? all[0];
  return { dir: t.dir!, title: t.title, href: first.href ?? `/notes/${first.slug}/` };
});

function Tree({ nodes, path, onPick }: { nodes: Node[]; path: string; onPick: () => void }) {
  return (
    <ul>
      {nodes.map((n) =>
        n.slug || n.href ? (
          <li key={n.slug ?? n.href}>
            <Link href={n.href ?? `/notes/${n.slug}/`} onClick={onPick} className={contains(n, path) ? 'nav-link active' : 'nav-link'}>
              <span>{n.title}</span>
              {n.done && <span className="dot" title="Đã viết lại" />}
            </Link>
          </li>
        ) : (
          <li key={n.dir}>
            <Folder node={n} path={path} onPick={onPick} />
          </li>
        ))}
    </ul>
  );
}

// Chỉ render nhánh con khi mở, tránh đưa hàng trăm link vào mỗi trang.
function Folder({ node, path, onPick }: { node: Node; path: string; onPick: () => void }) {
  const active = contains(node, path);
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? active;
  const topic = TOPICS[node.dir ?? ''];
  return (
    <>
      <button className={topic ? 'nav-folder topic' : 'nav-folder'} aria-expanded={open} onClick={() => setToggled(!open)}>
        {topic && <topic.icon size={16} color={topic.color} />}
        <span>{node.title}</span>
        <ChevronRight className="chevron" size={14} />
      </button>
      {open && <Tree nodes={node.children!} path={path} onPick={onPick} />}
    </>
  );
}

export default function Shell({ children }: { children: ReactNode }) {
  const raw = usePathname();
  const path = raw.endsWith('/') ? raw : `${raw}/`;
  const [menu, setMenu] = useState(false);
  const { go, bar } = usePageTransition();
  const topic = topicOf(path);
  const color = topic ? TOPICS[topic].color : HOME_COLOR;
  const sidebar = useRef<HTMLElement>(null);

  useEffect(() => {
    // Cuộn sidebar tới bài đang mở.
    const el = sidebar.current;
    const active = el?.querySelector<HTMLElement>('.nav-link.active');
    if (el && active) el.scrollTop = active.offsetTop - el.clientHeight / 2;
  }, [path]);

  return (
    <>
      <Backdrop color={color} path={path} />
      <header className="topbar" style={{ '--tc': color } as CSSProperties}>
        <button className="icon-btn menu-btn" aria-label="Mục lục" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          {menu ? <X size={18} /> : <Menu size={18} />}
        </button>
        <Link href="/" className="brand" aria-label="Dev Notes, về trang chủ">
          <svg className="brand-cube" viewBox="-30 -34 60 68" width={38} aria-hidden>
            <path className="iso-left" d="M-27-15.5 0 0v31L-27 15.5Z" />
            <path className="iso-right" d="M27-15.5 0 0v31l27-15.5Z" />
            <path className="iso-top" d="M0-31 27-15.5 0 0-27-15.5Z" />
          </svg>
          <span className="brand-name" aria-hidden>
            {[...'Dev Notes'].map((ch, i) => (ch === ' ' ? ' ' : <i key={i} className={i > 3 ? 'tint' : undefined} style={{ '--i': i } as CSSProperties}>{ch}</i>))}
          </span>
        </Link>
        <nav className="dock" aria-label="Chủ đề">
          {DOCK.map(({ dir, title, href }) => {
            const { icon: Icon, color } = TOPICS[dir];
            return (
              <Link key={dir} href={href} className="dock-item" aria-label={title} aria-current={dir === topic ? 'true' : undefined} style={{ '--c': color } as CSSProperties}>
                <Icon size={18} /><span>{title}</span>
              </Link>
            );
          })}
        </nav>
        <div className="topbar-tools">
          <Search onGo={go} />
          <Link href="/radio/" className="icon-btn" aria-label="Đài radio đêm mưa" title="Đài radio đêm mưa"><CloudRain size={18} /></Link>
          <Link href="/aquarium/" className="icon-btn" aria-label="Bể cá nhỏ" title="Bể cá nhỏ"><Fish size={18} /></Link>
          <ThemeToggle />
        </div>
        <div className="progress" />
        {bar}
      </header>
      <div className="layout">
        <nav ref={sidebar} className={menu ? 'sidebar open' : 'sidebar'}>
          <Tree nodes={nav as Node[]} path={path} onPick={() => setMenu(false)} />
        </nav>
        <SidebarHandle />
        <PageView path={path}>{children}</PageView>
      </div>
    </>
  );
}
