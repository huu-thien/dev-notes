'use client';
import { useEffect, useId, useState } from 'react';
import { useDarkMode } from './theme';

export default function Mermaid({ chart }: { chart: string }) {
  const id = 'm' + useId().replace(/[^a-z0-9]/gi, '');
  const dark = useDarkMode();
  const [svg, setSvg] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { default: mermaid } = await import('mermaid');
        mermaid.initialize({ startOnLoad: false, theme: dark ? 'dark' : 'neutral', securityLevel: 'strict' });
        const result = await mermaid.render(id, chart);
        if (alive) { setSvg(result.svg); setFailed(false); }
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => { alive = false; };
  }, [chart, dark, id]);

  if (failed) return <pre><code>{chart}</code></pre>;
  return <div className="mermaid-box" dangerouslySetInnerHTML={{ __html: svg }} />;
}
