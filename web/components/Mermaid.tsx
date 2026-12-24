'use client';
import { Maximize2, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { diagramTheme } from './diagram-theme';
import { useDarkMode } from './theme';

export default function Mermaid({ chart }: { chart: string }) {
  const id = 'm' + useId().replace(/[^a-z0-9]/gi, '');
  const dark = useDarkMode();
  const [svg, setSvg] = useState('');
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { default: mermaid } = await import('mermaid');
        const fontFamily = getComputedStyle(document.body).fontFamily;
        await document.fonts.ready; // đo chữ đúng font, tránh bị cắt nhãn
        mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', ...diagramTheme(dark, fontFamily) });
        const result = await mermaid.render(id, chart);
        if (alive) { setSvg(result.svg); setFailed(false); }
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => { alive = false; };
  }, [chart, dark, id]);

  useEffect(() => {
    if (!zoom) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setZoom(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom]);

  if (failed) return <pre className="diagram-error"><code>{chart}</code></pre>;
  return (
    <>
      <button className="diagram" onClick={() => setZoom(true)} aria-label="Phóng to sơ đồ">
        <span className="diagram-svg" dangerouslySetInnerHTML={{ __html: svg }} />
        <Maximize2 className="diagram-hint" size={15} />
      </button>
      {zoom && (
        <div className="overlay" onClick={() => setZoom(false)} role="dialog" aria-label="Sơ đồ phóng to">
          <div className="zoom-panel" onClick={(e) => e.stopPropagation()}>
            <button className="icon-btn zoom-close" onClick={() => setZoom(false)} aria-label="Đóng"><X size={18} /></button>
            <div className="zoom-svg" dangerouslySetInnerHTML={{ __html: svg }} />
          </div>
        </div>
      )}
    </>
  );
}
