import { useEffect, useRef, useState } from "react";
import { X, Play, Pause } from "lucide-react";

export function MediaIllustration({ variant = 0 }: { variant?: number }) {
  return variant === 2 ? (
    <MeetingIllustration />
  ) : variant === 0 ? (
    <svg
      viewBox="0 0 320 190"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label="Phối cảnh kiến trúc minh họa"
      className="h-full w-full object-cover"
    >
      <rect width="320" height="190" fill="#dbe5f2" />
      <path d="M0 160 132 52l142 59 46 79H0" fill="#aab9c8" />
      <path d="m32 182 97-133 78 141Z" fill="#263843" />
      <path d="m129 49 117 40 43 101h-82Z" fill="#4c6374" />
      <path d="m142 66 89 31 31 77-58-1Z" fill="#acc7da" />
      {[0, 1, 2, 3].map((n) => (
        <path
          key={n}
          d={`m${150 + n * 19} ${71 + n * 7} ${29 + n * 2} ${103 - n * 7}`}
          stroke="#4c6374"
          strokeWidth="5"
        />
      ))}
      <path
        d="m113 74 71 114M96 98l69 90M78 125l59 63M144 100l102 30M158 136l101 32"
        stroke="#8fa8b7"
        strokeWidth="3"
      />
      <circle cx="275" cy="32" r="17" fill="#f6ecd7" />
    </svg>
  ) : (
    <svg
      viewBox="0 0 320 190"
      role="img"
      aria-label="Bàn làm việc sáng tạo minh họa"
      className="h-full w-full object-cover"
    >
      <rect width="320" height="190" fill="#eadfd5" />
      <path d="m15 190 60-162 245 65v97Z" fill="#c2ae97" />
      <path d="m80 45 183 48-33 92-181-49Z" fill="#faf6f0" />
      <path
        d="m107 72 104 28m-117 9 115 30"
        stroke="#b6aad1"
        strokeWidth="16"
      />
      <rect x="230" y="7" width="67" height="70" rx="4" fill="#c2c8b8" />
      <path
        d="m244 45 15-24 19 13-3 27"
        fill="none"
        stroke="#88967c"
        strokeWidth="5"
      />
      <circle cx="30" cy="33" r="22" fill="#d4b1a6" />
      <path
        d="m260 152 43-27"
        stroke="#6e608d"
        strokeWidth="9"
        strokeLinecap="round"
      />
    </svg>
  );
}
export function MediaPreview({
  variant = 2,
  compact = false,
}: {
  variant?: number;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else if (dialog.current?.open) dialog.current.close();
  }, [open]);
  return (
    <>
      <button
        type="button"
        className={`overflow-hidden rounded-2xl border border-[var(--divider)] text-left ${compact ? "h-[92px] w-full" : "h-[210px] w-full max-w-[300px]"}`}
        onClick={() => setOpen(true)}
        aria-label="Mở ảnh minh họa"
      >
        <MediaIllustration variant={variant} />
      </button>
      <dialog
        ref={dialog}
        onCancel={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === dialog.current) setOpen(false);
        }}
        aria-label="Ảnh minh họa"
        className="m-auto w-[min(700px,85vw)] rounded-3xl border border-[var(--divider)] bg-[var(--surface-raised)] p-5 text-[var(--ink)] backdrop:bg-black/60"
      >
        <div className="mb-4 flex items-center justify-between">
          <p className="text-sm font-semibold">Ảnh minh họa · bản xem mẫu</p>
          <button
            aria-label="Đóng ảnh"
            className="rounded-lg p-2 hover:bg-[var(--selected)]"
            onClick={() => setOpen(false)}
          >
            <X size={18} />
          </button>
        </div>
        <div className="overflow-hidden rounded-2xl">
          <MediaIllustration variant={variant} />
        </div>
      </dialog>
    </>
  );
}
export function AudioPreview() {
  const [playing, setPlaying] = useState(false);
  const context = useRef<AudioContext | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      void context.current?.close();
    },
    [],
  );
  async function play() {
    if (playing) {
      void context.current?.close();
      context.current = null;
      setPlaying(false);
      if (timer.current) clearTimeout(timer.current);
      return;
    }
    try {
      const audio = new AudioContext();
      context.current = audio;
      await audio.resume();
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.frequency.value = 440;
      gain.gain.setValueAtTime(0.04, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 1.9);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start();
      oscillator.stop(audio.currentTime + 2);
      setPlaying(true);
      timer.current = setTimeout(() => {
        setPlaying(false);
        void audio.close();
        context.current = null;
      }, 2100);
    } catch {
      setPlaying(false);
    }
  }
  return (
    <div className="flex w-fit max-w-full items-center gap-3 rounded-2xl bg-[var(--brand-soft)] py-1">
      <button
        aria-label={
          playing ? "Dừng âm thanh minh họa" : "Phát âm thanh minh họa"
        }
        onClick={() => void play()}
        className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--brand)] text-[var(--on-brand)]"
      >
        {playing ? <Pause size={16} /> : <Play size={16} className="ml-0.5" />}
      </button>
      <div>
        <p className="mb-1 text-[10px] font-medium text-[var(--ink-muted)]">
          Âm thanh minh họa
        </p>
        <div aria-hidden="true" className="flex h-6 items-center gap-[3px]">
          {[
            9, 14, 20, 13, 24, 17, 11, 19, 22, 12, 16, 25, 12, 19, 15, 10, 22,
            17, 12, 19, 24, 15, 9, 18, 14, 22, 12, 18,
          ].map((height, i) => (
            <span
              key={i}
              className={`w-[3px] rounded-full bg-[var(--brand)] ${height < 12 ? "h-2" : height < 17 ? "h-3" : height < 22 ? "h-5" : "h-6"}`}
            />
          ))}
        </div>
      </div>
      <span className="text-[10px] text-[var(--ink-muted)]">0:02</span>
    </div>
  );
}

function MeetingIllustration() {
  return (
    <svg
      role="img"
      aria-label="Buổi làm việc nhóm minh họa"
      viewBox="0 0 320 220"
      preserveAspectRatio="xMidYMid slice"
      className="h-full w-full"
    >
      <rect width="320" height="220" fill="#d5c6b8" />
      <rect x="12" y="12" width="120" height="94" fill="#eee9df" />
      <rect x="145" y="10" width="162" height="99" fill="#bed1cf" />
      <path
        d="M188 10v99m58-99v99m-101-50h162"
        stroke="#f9f5ed"
        strokeWidth="7"
      />
      <rect x="24" y="24" width="96" height="57" fill="#b1b0a8" />
      <path
        d="m34 67 24-27 18 14 13-9 21 19"
        stroke="#faf6e8"
        strokeWidth="4"
        fill="none"
      />
      <path d="M0 174 103 105l217 33v82H0" fill="#b38b69" />
      <path d="m91 119 165 24-81 64L19 171Z" fill="#d3ac83" />
      {[
        { x: 48, y: 99, bg: "#5a7569", skin: "#d6a078" },
        { x: 149, y: 91, bg: "#965d4c", skin: "#e2b58e" },
        { x: 272, y: 119, bg: "#4c617d", skin: "#c18e6b" },
      ].map(({ x, y, bg, skin }) => (
        <g key={x}>
          <path d={`M${x - 20} ${y + 17}q20-20 40 0l8 45h-56Z`} fill={bg} />
          <ellipse cx={x} cy={y} rx="12" ry="16" fill={skin} />
          <path
            d={`M${x - 12} ${y - 3}q-2-24 18-17 13 6 6 17l-8-10-16 10`}
            fill="#3a3029"
          />
        </g>
      ))}
      <path d="m83 130 46 6 7 35-45-8Z" fill="#53616d" />
      <path d="m91 163 45 8-13 8-46-9Z" fill="#d0d7d5" />
      <path d="m204 140 40 5-6 30-43-4Z" fill="#4a5966" />
      <path d="m195 171 43 4 7 8-43-4Z" fill="#d0d7d5" />
      <path d="m132 185 35-17 22 4-37 19Z" fill="#f1e8d9" />
      <ellipse cx="170" cy="151" rx="7" ry="3" fill="#f8f1df" />
      <path d="M164 151v13q6 5 12 0v-13" fill="#f8f1df" />
      <path d="M283 211q-8-47-40-42-35-2-41 51" fill="#685d78" />
      <ellipse cx="244" cy="162" rx="15" ry="19" fill="#e2ae88" />
      <path d="M227 164q-4-27 16-27 22 1 19 28l-8-16-27 15" fill="#3d302b" />
    </svg>
  );
}
