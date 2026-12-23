'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import nav from '@/lib/generated/nav.json';
import Search from './Search';
import { ThemeToggle } from './theme';

type Node = { title: string; slug?: string; done?: boolean; children?: Node[] };

const contains = (node: Node, path: string): boolean =>
  node.slug ? path === `/notes/${node.slug}/` : !!node.children?.some((c) => contains(c, path));

function Tree({ nodes, path, onPick }: { nodes: Node[]; path: string; onPick: () => void }) {
  return (
    <ul>
      {nodes.map((n) =>
        n.slug ? (
          <li key={n.slug}>
            <Link href={`/notes/${n.slug}/`} onClick={onPick} className={contains(n, path) ? 'nav-link active' : 'nav-link'}>
              {n.title}
              {n.done && <span className="dot" title="Đã viết lại" />}
            </Link>
          </li>
        ) : (
          <li key={n.title}>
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
  return (
    <>
      <button className="nav-folder" aria-expanded={open} onClick={() => setToggled(!open)}>
        <span>{open ? '▾' : '▸'}</span> {node.title}
      </button>
      {open && <Tree nodes={node.children!} path={path} onPick={onPick} />}
    </>
  );
}

export default function Shell({ children }: { children: ReactNode }) {
  const raw = usePathname();
  const path = raw.endsWith('/') ? raw : `${raw}/`;
  const [menu, setMenu] = useState(false);
  return (
    <>
      <header className="topbar">
        <button className="btn lg:hidden" aria-label="Mục lục" onClick={() => setMenu(!menu)}>☰</button>
        <Link href="/" className="font-bold">📓 Dev Notes</Link>
        <div className="ml-auto flex gap-2">
          <Search />
          <ThemeToggle />
        </div>
      </header>
      <div className="layout">
        <nav className={menu ? 'sidebar open' : 'sidebar'}>
          <Tree nodes={nav as Node[]} path={path} onPick={() => setMenu(false)} />
        </nav>
        <main className="min-w-0">{children}</main>
      </div>
    </>
  );
}
