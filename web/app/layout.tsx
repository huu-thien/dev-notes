import type { Metadata } from 'next';
import { Be_Vietnam_Pro, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import Shell from '@/components/Shell';
import './globals.css';

const body = Be_Vietnam_Pro({ subsets: ['latin', 'vietnamese'], weight: ['400', '500', '600', '700'], style: ['normal', 'italic'], variable: '--font-body' });
const display = Plus_Jakarta_Sans({ subsets: ['latin', 'vietnamese'], variable: '--font-display' });
const mono = JetBrains_Mono({ subsets: ['latin', 'vietnamese'], variable: '--font-code' });

export const metadata: Metadata = { title: { default: 'Dev Notes', template: '%s · Dev Notes' } };

const themeScript = `try{var t=localStorage.getItem('theme');if(t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches)document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={`${body.variable} ${display.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      {/* Extension trình duyệt (vd. Grammarly) chèn thuộc tính vào body trước khi hydrate */}
      <body suppressHydrationWarning>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
