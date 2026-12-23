'use client';
import { BookOpen, ChevronRight, Menu } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import nav from '@/lib/generated/nav.json';
import Search from './Search';
import { ThemeToggle } from './theme';
import { TOPICS } from './topics';

type Node = { title: string; dir?: string; slug?: string; href?: string; done?: boolean; children?: Node[] };

const contains = (node: Node, path: string): boolean =>
  node.href ? path.startsWith(node.href)
    : node.slug ? path === `/notes/${node.slug}/` : !!node.children?.some((c) => contains(c, path));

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
  const sidebar = useRef<HTMLElement>(null);

  useEffect(() => {
    // Cuộn sidebar tới bài đang mở.
    const el = sidebar.current;
    const active = el?.querySelector<HTMLElement>('.nav-link.active');
    if (el && active) el.scrollTop = active.offsetTop - el.clientHeight / 2;
  }, [path]);

  return (
    <>
      <div className="progress" />
      <header className="topbar">
        <button className="icon-btn menu-btn" aria-label="Mục lục" onClick={() => setMenu(!menu)}><Menu size={18} /></button>
        <Link href="/" className="brand">
          <span className="brand-mark"><BookOpen size={17} /></span> Dev Notes
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <Search />
          <ThemeToggle />
        </div>
      </header>
      <div className="layout">
        <nav ref={sidebar} className={menu ? 'sidebar open' : 'sidebar'}>
          <Tree nodes={nav as Node[]} path={path} onPick={() => setMenu(false)} />
        </nav>
        <main className="min-w-0">{children}</main>
      </div>
    </>
  );
}
