'use client';
import { Check, Copy } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';

export default function CodeBlock({ lang, children }: { lang: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(box.current?.querySelector('pre')?.textContent ?? '');
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <figure className="code" ref={box}>
      <figcaption>
        <span>{lang || 'text'}</span>
        <button onClick={copy} aria-label="Sao chép code">
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Đã chép' : 'Chép'}
        </button>
      </figcaption>
      {children}
    </figure>
  );
}
