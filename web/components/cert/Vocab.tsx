'use client';
import { Check, ChevronLeft, ChevronRight, Eye, EyeOff, Volume2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { VocabTopic, Word } from '@/lib/cert/types';
import { useProgress } from './progress';

type Mode = 'list' | 'cards' | 'quiz';
const MODES: [Mode, string][] = [['list', 'Danh sách'], ['cards', 'Lật thẻ'], ['quiz', 'Kiểm tra']];
const POS: Record<string, string> = { n: 'danh từ', v: 'động từ', adj: 'tính từ', adv: 'trạng từ' };

const shuffle = <T,>(items: T[]) => {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
};

function Speak({ text }: { text: string }) {
  const say = () => {
    if (!('speechSynthesis' in window)) return;
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = 'en-US';
    speech.rate = .9;
    speechSynthesis.cancel();
    speechSynthesis.speak(speech);
  };
  return <button className="speak" onClick={say} aria-label={`Nghe phát âm ${text}`} title="Nghe phát âm"><Volume2 size={16} /></button>;
}

/** Câu ví dụ, từ đang học được in đậm. */
function Example({ word, hide }: { word: Word; hide?: boolean }) {
  const [before, target, after] = word.example.split('*');
  return (
    <span className="word-example">
      <span lang="en">{before}<b>{target}</b>{after}</span>
      {!hide && <small>{word.translation}</small>}
    </span>
  );
}

function List({ words, known, toggle }: { words: Word[]; known: Set<string>; toggle: (en: string) => void }) {
  const [hide, setHide] = useState(false);
  const [open, setOpen] = useState<string[]>([]);
  return (
    <>
      <button className="btn vocab-hide" aria-pressed={hide} onClick={() => { setHide(!hide); setOpen([]); }}>
        {hide ? <Eye size={15} /> : <EyeOff size={15} />} {hide ? 'Hiện nghĩa' : 'Che nghĩa'}
      </button>
      <ul className="words">
        {words.map((w) => {
          const covered = hide && !open.includes(w.en);
          const done = known.has(w.en);
          return (
            <li key={w.en} className={done ? 'done' : ''}>
              <Speak text={w.en} />
              <span className="word-main">
                <b lang="en">{w.en}</b> <i>{POS[w.pos]}</i>
                {covered ? <button className="word-cover" onClick={() => setOpen([...open, w.en])}>Xem nghĩa</button> : <span>{w.vi}</span>}
              </span>
              <Example word={w} hide={covered} />
              <button className="word-known" aria-pressed={done} aria-label={`Đã thuộc ${w.en}`} title={done ? 'Đã thuộc' : 'Đánh dấu đã thuộc'} onClick={() => toggle(w.en)}><Check size={15} strokeWidth={3} /></button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Cards({ words, known, mark }: { words: Word[]; known: Set<string>; mark: (en: string, known: boolean) => void }) {
  // Chốt thứ tự lúc mở: từ chưa thuộc đứng trước, bấm "Đã thuộc" không làm thẻ nhảy chỗ.
  const [deck] = useState(() => [...words].sort((a, b) => Number(known.has(a.en)) - Number(known.has(b.en))));
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const w = deck[index];
  const go = (step: number) => { setIndex((index + step + deck.length) % deck.length); setFlipped(false); };
  const answer = (ok: boolean) => { mark(w.en, ok); go(1); };
  return (
    <div className="flash">
      <p className="meta">Thẻ {index + 1}/{deck.length}{known.has(w.en) && ' · đã thuộc'}</p>
      <div className="flash-card">
        <button key={`${w.en}${flipped}`} className="flash-face" onClick={() => setFlipped(!flipped)}>
          {flipped
            ? <><strong>{w.vi}</strong><Example word={w} /></>
            : <><strong lang="en">{w.en}</strong><small>{POS[w.pos]}. Bấm để xem nghĩa</small></>}
        </button>
        <Speak text={w.en} />
      </div>
      <div className="flash-nav">
        <button className="btn" onClick={() => go(-1)} aria-label="Thẻ trước"><ChevronLeft size={16} /></button>
        <button className="btn" onClick={() => answer(false)}>Chưa thuộc</button>
        <button className="btn on" onClick={() => answer(true)}>Đã thuộc</button>
        <button className="btn" onClick={() => go(1)} aria-label="Thẻ sau"><ChevronRight size={16} /></button>
      </div>
    </div>
  );
}

/** Mỗi câu: một từ và bốn nghĩa. Nghĩa sai ưu tiên cùng loại từ để không đoán được. */
const makeQuiz = (words: Word[]) => shuffle(words).map((word) => {
  const others = shuffle(words.filter((x) => x !== word)).sort((a, b) => Number(b.pos === word.pos) - Number(a.pos === word.pos));
  return { word, options: shuffle([word, ...others.slice(0, 3)]) };
});

function Test({ words, mark }: { words: Word[]; mark: (en: string, known: boolean) => void }) {
  const [quiz, setQuiz] = useState(() => makeQuiz(words));
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<Word>();
  const [wrong, setWrong] = useState<Word[]>([]);

  const start = (from: Word[]) => {
    const pool = makeQuiz(words);
    setQuiz(pool.filter((x) => from.includes(x.word))); setIndex(0); setPicked(undefined); setWrong([]);
  };

  if (index >= quiz.length) {
    return (
      <div className="panel">
        <h3>Đúng {quiz.length - wrong.length}/{quiz.length} từ</h3>
        {wrong.length > 0
          ? <><p>Các từ cần xem lại:</p><ul className="wrong-words">{wrong.map((w) => <li key={w.en}><b lang="en">{w.en}</b> {w.vi}</li>)}</ul></>
          : <p>Bạn nhớ hết các từ trong lượt này.</p>}
        <div className="chips">
          {wrong.length > 0 && <button className="btn on" onClick={() => start(wrong)}>Làm lại từ sai</button>}
          <button className="btn" onClick={() => start(words)}>Làm lại từ đầu</button>
        </div>
      </div>
    );
  }

  const { word, options } = quiz[index];
  const pick = (o: Word) => {
    setPicked(o);
    mark(word.en, o === word);
    if (o !== word) setWrong([...wrong, word]);
  };
  return (
    <div className="panel">
      <p className="meta">Câu {index + 1}/{quiz.length}</p>
      <p className="quiz-word"><b lang="en">{word.en}</b> <Speak text={word.en} /></p>
      <ul className="options">
        {options.map((o, i) => {
          const state = picked ? (o === word ? 'right' : o === picked ? 'wrong' : '') : '';
          return (
            <li key={o.en}>
              <button className={`option ${state}`} disabled={!!picked} onClick={() => pick(o)}>
                <b>{String.fromCharCode(65 + i)}</b><span>{o.vi}</span>
                {state === 'right' && <Check size={16} />}{state === 'wrong' && <X size={16} />}
              </button>
            </li>
          );
        })}
      </ul>
      {picked && <><p className="quiz-example"><Example word={word} /></p>
        <button className="btn on" onClick={() => { setIndex(index + 1); setPicked(undefined); }}>{index === quiz.length - 1 ? 'Xem kết quả' : 'Câu tiếp'}</button></>}
    </div>
  );
}

export default function Vocab({ courseId, topics }: { courseId: string; topics: VocabTopic[] }) {
  const { progress, update } = useProgress(courseId);
  const [topic, setTopic] = useState(topics[0]);
  const [mode, setMode] = useState<Mode>('list');
  const nav = useRef<HTMLElement>(null);
  const known = new Set(progress.words);

  // Chủ đề đang mở nằm ở phần # của địa chỉ, tải lại trang vẫn giữ nguyên.
  useEffect(() => {
    const saved = topics.find((t) => `#${t.id}` === location.hash);
    if (saved) setTopic(saved);
  }, [topics]);

  // Màn hình hẹp: thanh chủ đề cuộn ngang, đưa chủ đề đang mở vào giữa.
  useEffect(() => {
    const el = nav.current?.querySelector<HTMLElement>('[aria-current]');
    if (el) nav.current!.scrollLeft = el.offsetLeft - (nav.current!.clientWidth - el.offsetWidth) / 2;
  }, [topic]);

  const open = (t: VocabTopic) => { setTopic(t); history.replaceState(history.state, '', `#${t.id}`); };
  const mark = (en: string, on: boolean) =>
    update((p) => ({ ...p, words: on ? [...new Set([...p.words, en])] : p.words.filter((x) => x !== en) }));
  const knownIn = (t: VocabTopic) => t.words.filter((w) => known.has(w.en)).length;

  return (
    <div className="vocab">
      <nav ref={nav} className="vocab-topics" aria-label="Chủ đề từ vựng">
        {topics.map((t) => (
          <button key={t.id} aria-current={t === topic ? 'true' : undefined} onClick={() => open(t)}>
            <span>{t.title}</span><small>{knownIn(t)}/{t.words.length}</small>
            <i style={{ width: `${(knownIn(t) / t.words.length) * 100}%` }} aria-hidden />
          </button>
        ))}
      </nav>
      <section aria-labelledby="vocab-title">
        <h2 id="vocab-title">{topic.title}</h2>
        <p className="lead">{topic.note}</p>
        <div className="vocab-modes" role="group" aria-label="Cách học">
          {MODES.map(([id, label]) => <button key={id} aria-pressed={mode === id} onClick={() => setMode(id)}>{label}</button>)}
        </div>
        {/* key: đổi chủ đề thì bắt đầu lại từ thẻ hoặc câu đầu. */}
        {mode === 'list' && <List key={topic.id} words={topic.words} known={known} toggle={(en) => mark(en, !known.has(en))} />}
        {mode === 'cards' && <Cards key={topic.id} words={topic.words} known={known} mark={mark} />}
        {mode === 'quiz' && <Test key={topic.id} words={topic.words} mark={mark} />}
      </section>
    </div>
  );
}
