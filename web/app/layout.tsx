import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Shell from '@/components/Shell';
import './globals.css';

export const metadata: Metadata = { title: { default: 'Dev Notes', template: '%s · Dev Notes' } };

const themeScript = `try{var t=localStorage.getItem('theme');if(t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches)document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
