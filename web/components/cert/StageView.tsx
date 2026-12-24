'use client';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Stage } from '@/lib/cert/types';
import Mermaid from '../Mermaid';
import { scrollToTop } from '../scrollTop';
import { useProgress } from './progress';
import Quiz from './Quiz';
import Splitter from './Splitter';

// WebGL chỉ có ở trình duyệt.
const Scene3D = dynamic(() => import('./Scene3D'), { ssr: false, loading: () => <p className="scene-wait">Đang dựng sa bàn 3D…</p> });

// Khối ```mermaid được vẽ thành sơ đồ, các khối khác giữ nguyên.
const Pre = ({ children }: { children?: React.ReactNode }) => {
  const code = children as React.ReactElement<{ className?: string; children?: string }>;
  return code?.props?.className === 'language-mermaid' ? <Mermaid chart={String(code.props.children)} /> : <pre>{children}</pre>;
};

const Md = ({ children }: { children: string }) => (
  <div className="prose-cert"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{ pre: Pre }}>{children}</ReactMarkdown></div>
);

type Tab = 'lesson' | 'scenario' | 'quiz';

export default function StageView({ courseId, stage }: { courseId: string; stage: Stage }) {
  const { progress, update } = useProgress(courseId);
  const [tab, setTab] = useState<Tab>('lesson');
  const [li, setLi] = useState(0);
  const [si, setSi] = useState(0);
  const [step, setStep] = useState(0);
  const [fi, setFi] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [selected, setSelected] = useState<string>();
  const [view, setView] = useState(0);
  const [listOpen, setListOpen] = useState(false);

  const lesson = stage.lessons[li];
  const scenario = stage.scenarios[si];
  const current = scenario?.steps[step];
  const flat = !stage.nodes?.length;
  const tabs: [Tab, React.ReactNode][] = [
    ['lesson', <>Bài học <i>{stage.lessons.length}</i></>],
    ...(!stage.scenarios.length ? [] : [['scenario', <>{flat ? 'Tình huống' : 'Kịch bản'} <i>{stage.scenarios.length}</i></>] as [Tab, React.ReactNode]]),
    ...(stage.quiz.length ? [['quiz', <>Câu hỏi <i>{stage.quiz.length}</i></>] as [Tab, React.ReactNode]] : []),
  ];
  const nodes = stage.nodes ?? [];
  const flows = (tab === 'scenario' ? current?.flows : lesson.flows) ?? [];
  const flow = tab === 'quiz' ? undefined : flows[fi] ?? flows[0];

  // Sa bàn lớn dần theo bài học; ở kịch bản và câu hỏi thì hiện đầy đủ.
  const visible = useMemo(() => {
    const hidden = new Set(tab === 'lesson' ? stage.lessons.slice(li + 1).flatMap((l) => l.adds ?? []) : []);
    return new Set((stage.nodes ?? []).map((n) => n.id).filter((id) => !hidden.has(id)));
  }, [stage, tab, li]);

  // Ở kịch bản chỉ làm nổi những khối có mặt trong kịch bản đang xem.
  const involved = scenario?.steps.flatMap((s) => [...(s.failed ?? []), ...(s.flows ?? []).flatMap((f) => f.path)]) ?? [];

  const picked = nodes.find((n) => n.id === selected && visible.has(n.id));
  const key = (id: string) => `${stage.id}/${id}`;
  // Đổi bài không đổi địa chỉ nên trình duyệt giữ nguyên chỗ cuộn, phải tự đưa về đầu trang.
  const go = (next: Tab) => { setTab(next); setFi(0); setStep(0); setSelected(undefined); scrollToTop(); };
  const openLesson = (i: number) => { setLi(i); setFi(0); setSelected(undefined); scrollToTop(); };
  const finishLesson = () => {
    update((p) => ({ ...p, lessons: [...new Set([...p.lessons, key(lesson.id)])] }));
    if (li < stage.lessons.length - 1) openLesson(li + 1);
    else go(stage.scenarios.length ? 'scenario' : 'quiz');
  };

  const scene = flat ? null : <div className="stage-scene">
      {/* Lăn chuột thường là cuộn trang, giữ Ctrl mới tới tay khối 3D để phóng to. */}
      <div className="scene-box" onWheelCapture={(e) => { if (!e.ctrlKey && !e.metaKey) e.stopPropagation(); }}>
        <Scene3D key={view} nodes={nodes} visible={visible} playing={playing}
          focus={tab === 'lesson' ? lesson.focus ?? [] : tab === 'scenario' ? involved : []} failed={tab === 'scenario' ? current?.failed ?? [] : []}
          flow={flow} selected={selected} onSelect={setSelected} />
        <div className="scene-tools">
          <button className="icon-btn" aria-label={playing ? 'Tạm dừng' : 'Chạy'} onClick={() => setPlaying(!playing)}>
            {playing ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button className="icon-btn" aria-label="Về góc nhìn ban đầu" onClick={() => setView(view + 1)}><RotateCcw size={15} /></button>
        </div>
      </div>
      <p className="hint">Kéo để xoay, giữ Ctrl và lăn chuột để phóng to, bấm vào khối để xem giải thích.</p>
      {picked && (
        <div className="panel info">
          <h4>{picked.label}</h4>
          <Md>{picked.info}</Md>
        </div>
      )}
      {tab !== 'quiz' && flows.length > 0 && (
        <div className="panel">
          <div className="chips">
            {flows.map((f, i) => (
              <button key={f.label} className={f === flow ? 'btn on' : 'btn'} onClick={() => setFi(i)}>{f.ok ? '✓' : '✕'} {f.label}</button>
            ))}
          </div>
          <p className={flow?.ok ? 'flow-note ok' : 'flow-note no'}>{flow?.note}</p>
        </div>
      )}
    </div>;

  const text = (
    <div className="stage-text">
      {tab === 'lesson' && (
        <>
          <details className="lessons" open={listOpen} onToggle={(e) => setListOpen(e.currentTarget.open)}>
            <summary>
              <span>Bài {li + 1}/{stage.lessons.length}</span>
              <span className="ticks" aria-hidden>
                {stage.lessons.map((l, i) => <i key={l.id} className={i === li ? 'here' : progress.lessons.includes(key(l.id)) ? 'full' : ''} />)}
              </span>
              <span className="lessons-toggle">Danh sách bài <ChevronDown size={14} /></span>
            </summary>
            <ol>
              {stage.lessons.map((l, i) => (
                <li key={l.id}>
                  <button aria-current={i === li ? 'step' : undefined} onClick={() => { openLesson(i); setListOpen(false); }}>
                    <span>{l.title}</span>
                    {progress.lessons.includes(key(l.id)) && <Check size={15} aria-label="Đã học" />}
                  </button>
                </li>
              ))}
            </ol>
          </details>
          <h2>{lesson.title}</h2>
          <Md>{lesson.body}</Md>
          <div className="pager">
            <button className="btn" disabled={li === 0} onClick={() => openLesson(li - 1)}><ChevronLeft size={14} /> Bài trước</button>
            <button className="btn on" onClick={finishLesson}>Đã hiểu, sang tiếp <ChevronRight size={14} /></button>
          </div>
        </>
      )}

      {tab === 'scenario' && scenario && (
        <>
          <div className="chips">
            {stage.scenarios.map((s, i) => (
              <button key={s.id} className={i === si ? 'btn on' : 'btn'} onClick={() => { setSi(i); setStep(0); setFi(0); }}>{s.title}</button>
            ))}
          </div>
          <h2>{scenario.title}</h2>
          <Md>{scenario.question}</Md>
          <div className="chips">
            {scenario.steps.map((s, i) => (
              <button key={s.label} className={i === step ? 'btn on' : 'btn'} onClick={() => { setStep(i); setFi(0); }}>{i + 1}. {s.label}</button>
            ))}
          </div>
          <div className="panel"><Md>{current.explanation}</Md></div>
        </>
      )}

      {tab === 'quiz' && (
        <Quiz courseId={courseId} questions={stage.quiz}
          onDone={(correct, total) => update((p) => ({ ...p, quiz: { ...p.quiz, [stage.id]: { correct, total } } }))} />
      )}
    </div>
  );

  return (
    <div className={flat ? 'stage flat' : 'stage'}>
      <div className="stage-tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => go(id)}>{label}</button>
        ))}
      </div>

      {flat ? (
        <div className={tab === 'lesson' ? 'flat-grid with-toc' : 'flat-grid'}>
          {tab === 'lesson' && (
            <nav className="toc" aria-label="Các bài trong part">
              <ol>
                {stage.lessons.map((l, i) => (
                  <li key={l.id}>
                    <button aria-current={i === li ? 'step' : undefined} onClick={() => openLesson(i)}>
                      <span>{l.title}</span>
                      {progress.lessons.includes(key(l.id)) && <Check size={14} aria-label="Đã học" />}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
          )}
          {text}
        </div>
      ) : (
        <Splitter left={scene} right={text} />
      )}
    </div>
  );
}
