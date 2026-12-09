// Avatar kartun hewan (SVG buatan sendiri, tanpa aset luar). Gaya seragam: latar pastel, wajah bulat, pipi merona.
const Eyes = ({ y = 50, dx = 11, r = 4.2 }) => (
  <g>
    <circle cx={50 - dx} cy={y} r={r} fill="#1f2433" /><circle cx={50 + dx} cy={y} r={r} fill="#1f2433" />
    <circle cx={50 - dx + 1.4} cy={y - 1.5} r={1.4} fill="#fff" /><circle cx={50 + dx + 1.4} cy={y - 1.5} r={1.4} fill="#fff" />
  </g>
);
const Cheeks = ({ y = 60, dx = 18 }) => (
  <g fill="#ff8fa3" opacity="0.55"><ellipse cx={50 - dx} cy={y} rx="5" ry="3" /><ellipse cx={50 + dx} cy={y} rx="5" ry="3" /></g>
);
const Smile = ({ y = 62 }) => <path d={`M44 ${y} Q50 ${y + 6} 56 ${y}`} stroke="#1f2433" strokeWidth="2.4" fill="none" strokeLinecap="round" />;

export const AVATARS = [
  {
    id: 'kucing', name: 'Kucing', bg: '#ffe3c4',
    art: (
      <g>
        <path d="M24 44 L28 18 L44 32 Z" fill="#f29a4a" /><path d="M76 44 L72 18 L56 32 Z" fill="#f29a4a" />
        <path d="M30 38 L31 25 L40 33 Z" fill="#ffc6a8" /><path d="M70 38 L69 25 L60 33 Z" fill="#ffc6a8" />
        <ellipse cx="50" cy="56" rx="30" ry="27" fill="#f6a85b" />
        <path d="M50 30 L46 40 L54 40 Z" fill="#e08a3c" />
        <ellipse cx="50" cy="64" rx="13" ry="9" fill="#fff4e6" />
        <Eyes y={52} /><Cheeks y={61} dx={20} />
        <path d="M47 59 L53 59 L50 62 Z" fill="#e56b7e" /><Smile y={64} />
        <g stroke="#8a5a2b" strokeWidth="1.4" strokeLinecap="round"><path d="M22 60 L35 61" /><path d="M23 66 L35 64" /><path d="M78 60 L65 61" /><path d="M77 66 L65 64" /></g>
      </g>
    ),
  },
  {
    id: 'panda', name: 'Panda', bg: '#dff3e4',
    art: (
      <g>
        <circle cx="27" cy="31" r="10" fill="#2b2f3a" /><circle cx="73" cy="31" r="10" fill="#2b2f3a" />
        <ellipse cx="50" cy="55" rx="30" ry="28" fill="#fff" />
        <ellipse cx="38" cy="51" rx="8" ry="10" fill="#2b2f3a" transform="rotate(-20 38 51)" />
        <ellipse cx="62" cy="51" rx="8" ry="10" fill="#2b2f3a" transform="rotate(20 62 51)" />
        <circle cx="39" cy="50" r="3.4" fill="#fff" /><circle cx="61" cy="50" r="3.4" fill="#fff" />
        <circle cx="39.6" cy="49.4" r="1.8" fill="#1f2433" /><circle cx="61.6" cy="49.4" r="1.8" fill="#1f2433" />
        <ellipse cx="50" cy="61" rx="5" ry="3.4" fill="#2b2f3a" /><Smile y={66} /><Cheeks y={64} dx={21} />
      </g>
    ),
  },
  {
    id: 'rubah', name: 'Rubah', bg: '#ffe0d2',
    art: (
      <g>
        <path d="M22 46 L24 14 L44 34 Z" fill="#f06a35" /><path d="M78 46 L76 14 L56 34 Z" fill="#f06a35" />
        <path d="M28 38 L28 23 L39 33 Z" fill="#3a2a2a" /><path d="M72 38 L72 23 L61 33 Z" fill="#3a2a2a" />
        <path d="M18 48 Q50 18 82 48 Q80 76 50 84 Q20 76 18 48 Z" fill="#f27a40" />
        <path d="M20 54 Q34 58 50 84 Q66 58 80 54 Q78 76 50 86 Q22 76 20 54 Z" fill="#fff4ea" />
        <Eyes y={53} dx={13} /><circle cx="50" cy="68" r="4" fill="#2b2f3a" /><Cheeks y={64} dx={21} />
      </g>
    ),
  },
  {
    id: 'beruang', name: 'Beruang', bg: '#e8dcff',
    art: (
      <g>
        <circle cx="26" cy="30" r="11" fill="#9b6b43" /><circle cx="74" cy="30" r="11" fill="#9b6b43" />
        <circle cx="26" cy="30" r="5.5" fill="#d9a77a" /><circle cx="74" cy="30" r="5.5" fill="#d9a77a" />
        <circle cx="50" cy="55" r="30" fill="#a8774d" />
        <ellipse cx="50" cy="64" rx="13" ry="10" fill="#e8c39d" />
        <Eyes y={50} dx={12} /><ellipse cx="50" cy="60" rx="5" ry="3.6" fill="#3a2a22" /><Smile y={65} /><Cheeks y={60} dx={22} />
      </g>
    ),
  },
  {
    id: 'kelinci', name: 'Kelinci', bg: '#ffe1ee',
    art: (
      <g>
        <ellipse cx="38" cy="22" rx="7" ry="20" fill="#fff" /><ellipse cx="62" cy="22" rx="7" ry="20" fill="#fff" />
        <ellipse cx="38" cy="22" rx="3.5" ry="14" fill="#ffb3c8" /><ellipse cx="62" cy="22" rx="3.5" ry="14" fill="#ffb3c8" />
        <ellipse cx="50" cy="58" rx="28" ry="26" fill="#fff" />
        <Eyes y={54} dx={11} /><Cheeks y={63} dx={18} />
        <path d="M47 62 L53 62 L50 65 Z" fill="#ff7f9f" /><path d="M50 65 L50 68" stroke="#1f2433" strokeWidth="2" />
        <path d="M44 68 Q47 71 50 68 Q53 71 56 68" stroke="#1f2433" strokeWidth="2" fill="none" strokeLinecap="round" />
      </g>
    ),
  },
  {
    id: 'burung-hantu', name: 'Burung hantu', bg: '#d9efff',
    art: (
      <g>
        <path d="M24 34 L30 18 L40 30 Z" fill="#7a5a3a" /><path d="M76 34 L70 18 L60 30 Z" fill="#7a5a3a" />
        <ellipse cx="50" cy="56" rx="29" ry="29" fill="#8f6a45" />
        <ellipse cx="50" cy="66" rx="17" ry="16" fill="#e9d2b0" />
        <circle cx="38" cy="48" r="11" fill="#fff" /><circle cx="62" cy="48" r="11" fill="#fff" />
        <circle cx="38" cy="48" r="5.5" fill="#1f2433" /><circle cx="62" cy="48" r="5.5" fill="#1f2433" />
        <circle cx="39.8" cy="46.2" r="1.9" fill="#fff" /><circle cx="63.8" cy="46.2" r="1.9" fill="#fff" />
        <path d="M45 56 L55 56 L50 63 Z" fill="#f4b23c" />
        <g stroke="#c9a882" strokeWidth="1.6" fill="none"><path d="M42 69 q3 3 6 0" /><path d="M52 69 q3 3 6 0" /><path d="M47 74 q3 3 6 0" /></g>
      </g>
    ),
  },
  {
    id: 'katak', name: 'Katak', bg: '#e6f7c9',
    art: (
      <g>
        <circle cx="34" cy="34" r="12" fill="#6cc46b" /><circle cx="66" cy="34" r="12" fill="#6cc46b" />
        <ellipse cx="50" cy="60" rx="32" ry="24" fill="#7dd37a" />
        <circle cx="34" cy="33" r="7" fill="#fff" /><circle cx="66" cy="33" r="7" fill="#fff" />
        <circle cx="35" cy="33" r="3.8" fill="#1f2433" /><circle cx="67" cy="33" r="3.8" fill="#1f2433" />
        <circle cx="36.2" cy="31.8" r="1.3" fill="#fff" /><circle cx="68.2" cy="31.8" r="1.3" fill="#fff" />
        <path d="M34 64 Q50 76 66 64" stroke="#2f6b2e" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <Cheeks y={62} dx={24} />
      </g>
    ),
  },
  {
    id: 'singa', name: 'Singa', bg: '#fff1c7',
    art: (
      <g>
        <g fill="#d9822b">
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2;
            return <circle key={i} cx={50 + Math.cos(a) * 30} cy={54 + Math.sin(a) * 30} r="11" />;
          })}
        </g>
        <circle cx="34" cy="33" r="6" fill="#f2c25a" /><circle cx="66" cy="33" r="6" fill="#f2c25a" />
        <circle cx="50" cy="55" r="25" fill="#f6c95e" />
        <ellipse cx="50" cy="64" rx="11" ry="8" fill="#fff2cf" />
        <Eyes y={51} dx={10} /><ellipse cx="50" cy="60" rx="4.5" ry="3.2" fill="#7a3e1d" /><Smile y={65} /><Cheeks y={60} dx={18} />
      </g>
    ),
  },
];

export const AVATAR_IDS = AVATARS.map((a) => a.id);

export function AvatarArt({ id, size = 64, title }) {
  const a = AVATARS.find((x) => x.id === id) || AVATARS[0];
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={title || `Avatar ${a.name}`}>
      <circle cx="50" cy="50" r="50" fill={a.bg} />
      {a.art}
    </svg>
  );
}
