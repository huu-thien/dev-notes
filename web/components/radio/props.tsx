// Đồ vật trong phòng, vẽ bằng SVG. Ánh sáng quy ước: đèn ở bên trái, trời xanh ở phía sau.

export function LampArt() {
  return (
    <svg viewBox="0 0 240 400" aria-hidden>
      <defs>
        <linearGradient id="r-brass" x1="0" x2="1"><stop offset="0" stopColor="#5b3a17" /><stop offset=".3" stopColor="#f0c878" /><stop offset=".5" stopColor="#a8742f" /><stop offset="1" stopColor="#3a2410" /></linearGradient>
        <linearGradient id="r-shade-off" x1="0" x2="1"><stop offset="0" stopColor="#4a4257" /><stop offset=".45" stopColor="#6d6378" /><stop offset="1" stopColor="#332c42" /></linearGradient>
        <radialGradient id="r-shade-on" cx=".5" cy=".82" r=".85"><stop offset="0" stopColor="#fff6d6" /><stop offset=".3" stopColor="#ffdc94" /><stop offset=".7" stopColor="#f2a24a" /><stop offset="1" stopColor="#b9622a" /></radialGradient>
      </defs>
      <path d="M116 150h8v200h-8z" fill="url(#r-brass)" />
      <ellipse cx="120" cy="262" rx="17" ry="24" fill="#2d5a55" />
      <path d="M107 252c2-10 8-13 11-13-5 7-7 21-4 38-7-4-9-14-7-25Z" fill="#8fd0bd" opacity=".55" />
      <path d="M112 236h16v5h-16zM112 283h16v6h-16z" fill="url(#r-brass)" />
      <path d="M66 372c4-20 30-26 54-26s50 6 54 26Z" fill="url(#r-brass)" />
      <ellipse cx="120" cy="372" rx="54" ry="9" fill="#3a2410" /><ellipse cx="120" cy="370" rx="53" ry="7" fill="#8d5f28" />
      <g className="shade">
        <path d="M74 28h92l54 128c-60 14-140 14-200 0Z" fill="url(#r-shade-off)" />
        <g className="shade-on">
          <path d="M74 28h92l54 128c-60 14-140 14-200 0Z" fill="url(#r-shade-on)" />
          <ellipse cx="120" cy="157" rx="98" ry="9" fill="#fff3cf" />
        </g>
        <path d="M88 29 48 161M103 29 83 165M120 29v138M137 29l20 136M152 29l40 132" stroke="#7a3d14" strokeWidth="1.3" opacity=".28" fill="none" />
        <path d="M74 28h92l2 6H72zM22 150c60 14 136 14 196 0l3 7c-62 15-140 15-202 0Z" fill="#8a4a20" opacity=".75" />
      </g>
      <path d="M113 18h14v10h-14z" fill="url(#r-brass)" /><circle cx="120" cy="14" r="6" fill="#e2b45f" />
      <g className="chain"><path d="M146 166v52" stroke="#d9a94f" strokeWidth="2" strokeDasharray="2.5 2.5" /><circle cx="146" cy="222" r="5" fill="#f0c878" /></g>
    </svg>
  );
}

export function CatArt() {
  return (
    <svg viewBox="0 0 300 150" aria-hidden>
      <defs>
        <linearGradient id="r-fur" x1="0" x2="1" y1=".2" y2=".6"><stop offset="0" stopColor="#f6b567" /><stop offset=".45" stopColor="#dd8a3f" /><stop offset="1" stopColor="#8f4a26" /></linearGradient>
        <radialGradient id="r-face" cx=".38" cy=".35" r=".8"><stop offset="0" stopColor="#ffcb85" /><stop offset=".6" stopColor="#e6964a" /><stop offset="1" stopColor="#b8672f" /></radialGradient>
        <linearGradient id="r-under" x1="0" x2="0" y1="0" y2="1"><stop offset=".55" stopColor="#4a1f1a" stopOpacity="0" /><stop offset="1" stopColor="#3a1720" stopOpacity=".6" /></linearGradient>
        <clipPath id="r-body"><path d="M66 146C52 104 92 60 152 47c64-13 124 16 131 66 3 21-4 33-20 33Z" /></clipPath>
      </defs>
      <g className="tail">
        <path d="M262 134c22 2 27 18 26 40-1 20-8 30 2 42" fill="none" stroke="#a9602e" strokeWidth="18" strokeLinecap="round" />
        <path d="M258 131c20 2 25 18 24 41-1 18-6 28 1 38" fill="none" stroke="#d9873f" strokeWidth="8" strokeLinecap="round" opacity=".8" />
        <path d="m279 160 19 3M278 178l19 2M275 196l18 0" stroke="#7a3a1d" strokeWidth="5" strokeLinecap="round" opacity=".7" />
        <path d="M285 206c0 5 2 8 5 10" stroke="#f9e3c4" strokeWidth="16" strokeLinecap="round" fill="none" />
      </g>
      <g className="body">
        <path d="M66 146C52 104 92 60 152 47c64-13 124 16 131 66 3 21-4 33-20 33Z" fill="url(#r-fur)" />
        <g clipPath="url(#r-body)">
          <g fill="none" stroke="#8a4320" strokeLinecap="round" opacity=".55">
            <path d="M140 44c8 12 10 24 6 38" strokeWidth="8" /><path d="M168 38c9 14 12 28 8 44" strokeWidth="9" />
            <path d="M198 38c10 13 14 26 11 40" strokeWidth="9" /><path d="M228 46c9 10 14 20 13 31" strokeWidth="8" /><path d="M256 60c8 9 12 16 13 25" strokeWidth="7" />
          </g>
          <path d="M194 148c-14-36 12-64 44-58 26 5 42 26 40 58Z" fill="#d07d39" opacity=".55" />
          <path d="M194 146c-12-34 12-62 44-56" fill="none" stroke="#7a3a1d" strokeWidth="2.5" opacity=".6" strokeLinecap="round" />
          <path d="M60 40h240v110H60z" fill="url(#r-under)" />
        </g>
        <path d="M118 60c12-6 22-10 34-13 64-13 124 16 131 66" fill="none" stroke="#b9b4ff" strokeWidth="2.5" opacity=".5" strokeLinecap="round" />
        <path d="M196 146c2-12 16-16 34-15 16 1 24 7 24 15Z" fill="#e59a52" />
      </g>
      <path d="M46 146c-2-13 9-18 24-17 12 1 20 7 20 17Z" fill="#f9dcb6" /><path d="M96 146c-1-12 9-17 23-16 13 1 20 7 19 16Z" fill="#f0c998" />
      <path d="M58 146v-7M70 146v-7M109 146v-7M121 146v-7" stroke="#9a5a30" strokeWidth="1.8" strokeLinecap="round" opacity=".6" />
      <g className="head">
        <g className="ear"><path d="M49 77c-3-18-3-32 3-41 11 4 22 13 29 24Z" fill="#e0934a" /><path d="M55 68c-2-11-2-18 1-24 7 4 13 9 17 15Z" fill="#b9565a" opacity=".75" /></g>
        <path d="M106 58c9-11 20-19 32-21 4 11 2 26-4 41Z" fill="#c4743a" /><path d="M112 58c7-7 13-12 20-14 1 8 0 16-3 24Z" fill="#8d3f48" opacity=".7" />
        <path d="M92 52c30 0 51 18 51 44 0 25-22 40-51 40s-51-15-51-40c0-26 21-44 51-44Z" fill="url(#r-face)" />
        <path d="M92 53v17M80 55l3 14M104 55l-3 14M44 90l14 4M43 101l14 0M140 90l-14 4M141 101l-14 0" stroke="#8a4320" strokeWidth="4.5" strokeLinecap="round" opacity=".6" />
        <path d="M92 103c12 0 25 6 25 17s-12 16-25 16-25-5-25-16 13-17 25-17Z" fill="#fdebd0" />
        <g className="shut" fill="none" stroke="#45211a" strokeWidth="3" strokeLinecap="round"><path d="M60 95c4 6 14 6 18 0M106 95c4 6 14 6 18 0" /></g>
        <g className="open">
          <ellipse cx="69" cy="93" rx="10" ry="10.5" fill="#f4e27a" /><ellipse cx="115" cy="93" rx="10" ry="10.5" fill="#f4e27a" />
          <ellipse cx="70" cy="93" rx="5.5" ry="8.5" fill="#1d1210" /><ellipse cx="114" cy="93" rx="5.5" ry="8.5" fill="#1d1210" />
          <circle cx="67" cy="89" r="2.6" fill="#fff" /><circle cx="111" cy="89" r="2.6" fill="#fff" />
        </g>
        <path d="M86 107c4-2 8-2 12 0 0 4-3 7-6 7s-6-3-6-7Z" fill="#c0606a" />
        <path d="M92 114v4c-2 5-8 6-12 3M92 118c2 5 8 6 12 3" fill="none" stroke="#6b3324" strokeWidth="2" strokeLinecap="round" />
        <path d="M62 114 34 109M62 119l-27 4M122 114l28-5M122 119l27 4" stroke="#fff0d8" strokeWidth="1.2" strokeLinecap="round" opacity=".65" />
      </g>
    </svg>
  );
}

export function CoffeeArt() {
  return (
    <svg viewBox="0 0 120 210" aria-hidden>
      <defs>
        <linearGradient id="r-tin" x1="0" x2="1"><stop offset="0" stopColor="#f2d3a0" /><stop offset=".18" stopColor="#8d8794" /><stop offset=".45" stopColor="#c9c8da" /><stop offset=".75" stopColor="#5a566e" /><stop offset="1" stopColor="#8f93c4" /></linearGradient>
        <linearGradient id="r-coffee" x1="0" x2="1"><stop offset="0" stopColor="#8a4a1e" /><stop offset=".25" stopColor="#3b1a0c" /><stop offset="1" stopColor="#1c0b0a" /></linearGradient>
        <linearGradient id="r-milk" x1="0" x2="1"><stop offset="0" stopColor="#fff0cf" /><stop offset=".5" stopColor="#e6c596" /><stop offset="1" stopColor="#8b6f70" /></linearGradient>
      </defs>
      <g className="steam" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round"><path d="M50 58c-8-10 8-18 0-30s6-16 2-24" /><path d="M70 58c8-10-6-18 2-30s-6-14 0-22" /></g>
      <ellipse cx="60" cy="200" rx="50" ry="8" fill="#c9c0cf" opacity=".85" /><ellipse cx="60" cy="198" rx="42" ry="5.5" fill="#6d6378" />
      <path d="M31 134h58l-4 45H35z" fill="url(#r-coffee)" /><path d="M35 177h50l-1.5 18c-8 4-39 4-47 0Z" fill="url(#r-milk)" />
      <path d="M26 108h68l-8 86c-6 5-46 5-52 0Z" fill="#cfe0ff" opacity=".13" />
      <path d="M26 108h68l-8 86c-6 5-46 5-52 0Z" fill="none" stroke="#dfe6ff" strokeWidth="1.6" opacity=".55" />
      <path d="m36 114 6 74" stroke="#fff3d4" strokeWidth="4" strokeLinecap="round" opacity=".6" />
      <path className="drip" d="M60 112c2 4 3 5 3 7a3 3 0 0 1-6 0c0-2 1-3 3-7Z" fill="#5a2a10" />
      <path d="M16 101h88c0 5-8 8-16 8H32c-8 0-16-3-16-8Z" fill="url(#r-tin)" /><path d="M34 68h52l-3 34H37z" fill="url(#r-tin)" />
      <path d="M86 76c12-2 14 18-1 18" fill="none" stroke="#7f7c96" strokeWidth="4" />
      <ellipse cx="60" cy="67" rx="29" ry="5.5" fill="#dfdbe8" /><path d="M56 57h8l2 8H54z" fill="#4b475d" /><ellipse cx="60" cy="56" rx="7" ry="3.5" fill="#77728c" />
    </svg>
  );
}

const LEAVES = [
  'M112 196C98 150 60 128 22 140c10 34 46 58 90 56Z', 'M116 192c-26-42-22-94 8-128 26 38 24 90-8 128Z', 'M120 196c10-46 48-74 92-66-6 40-44 68-92 66Z',
  'M112 192C78 168 52 118 62 76c38 22 60 70 50 116Z', 'M122 192c0-48 26-90 66-102 8 44-20 88-66 102Z',
];

/** Chồng sách và chậu cây. */
export function ShelfArt() {
  return (
    <svg viewBox="0 0 240 400" aria-hidden>
      <defs>
        <linearGradient id="r-leaf" x1="0" x2="1" y1=".3" y2=".7"><stop offset="0" stopColor="#8fae5a" /><stop offset=".4" stopColor="#3d6b4c" /><stop offset="1" stopColor="#17363f" /></linearGradient>
        <linearGradient id="r-pot" x1="0" x2="1"><stop offset="0" stopColor="#e59562" /><stop offset=".45" stopColor="#a4553a" /><stop offset="1" stopColor="#472338" /></linearGradient>
        <linearGradient id="r-side" x1="0" x2="1"><stop offset="0" stopColor="#ffd9a0" stopOpacity=".35" /><stop offset=".4" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#0a0820" stopOpacity=".6" /></linearGradient>
      </defs>
      <g className="leaves">
        {LEAVES.map((d, i) => <path key={i} d={d} fill="url(#r-leaf)" stroke="#a9bfff" strokeOpacity=".28" strokeWidth="1.3" />)}
        <path d="M112 196C86 172 60 152 22 140M116 192c-2-40 2-84 8-128M120 196c24-30 54-52 92-66M112 192C98 150 80 108 62 76M122 192c14-38 36-72 66-102" fill="none" stroke="#c9d88a" strokeWidth="1.4" opacity=".5" />
      </g>
      <path d="M74 200h86l-10 70c-14 6-52 6-66 0Z" fill="url(#r-pot)" /><path d="M68 190h98v17H68z" fill="url(#r-pot)" /><path d="M68 205h98v4H68z" fill="#2c1220" opacity=".4" />
      {[
        ['M30 274h176v28H30z', '#7d3140'], ['M20 302h196v34H20z', '#2f5c62'], ['M36 336h178v24H36z', '#c58f45'], ['M14 360h208v32H14z', '#3b3566'],
      ].map(([d, fill]) => <g key={d}><path d={d} fill={fill} /><path d={d} fill="url(#r-side)" /></g>)}
      <g fill="none" stroke="#f1d194" strokeWidth="2" opacity=".7"><path d="M46 274v28M190 274v28M38 302v34M44 302v34M196 302v34M54 336v24M34 360v32M202 360v32M208 360v32" /></g>
      <g fill="#f1d194" opacity=".75"><path d="M76 286h70v4H76zM74 315h52v3H74zM74 322h84v3H74zM84 346h76v3H84zM64 373h98v5H64z" /></g>
    </svg>
  );
}
