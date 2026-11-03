// Stylized local artwork used only for explicitly labelled preview people.
export function PreviewPortrait({ name }: { name: string }) {
  const palette = [
    { bg: "#d3889d", shirt: "#8c294d", skin: "#e8b292", hair: "#302528" },
    { bg: "#adc4c8", shirt: "#315b69", skin: "#e6b58d", hair: "#3b2d29" },
    { bg: "#d9b35c", shirt: "#334537", skin: "#a96e47", hair: "#242827" },
    { bg: "#b5aaa1", shirt: "#695c79", skin: "#dba87c", hair: "#332724" },
    { bg: "#c8bfa2", shirt: "#9a7553", skin: "#edc4a4", hair: "#69503c" },
    { bg: "#b9bfde", shirt: "#44538a", skin: "#dba47e", hair: "#2e2935" },
  ];
  const index =
    [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) %
    palette.length;
  const p = palette[index];
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" className="h-full w-full">
      <rect width="64" height="64" rx="11" fill={p.bg} />
      <ellipse cx="32" cy="67" rx="25" ry="23" fill={p.shirt} />
      <path d="M26 40v9q6 7 12 0v-9" fill={p.skin} />
      <path
        d={
          index % 2
            ? "M18 27Q15 5 33 6q17 1 14 22l-5 7H21Z"
            : "M17 26q0-21 16-20 17 0 15 23l-4 18H20Z"
        }
        fill={p.hair}
      />
      <ellipse cx="32" cy="29" rx="12" ry="16" fill={p.skin} />
      <path
        d="M20 24q-2-16 13-16 14 0 12 17-7-3-10-11-6 9-15 10"
        fill={p.hair}
      />
      <path
        d="M25 28h3m9 0h3"
        stroke={p.hair}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {index % 2 ? (
        <path
          d="M21 33q2 13 11 13 10-1 12-13l-4 5-8 3-7-3Z"
          fill={p.hair}
          fillOpacity=".8"
        />
      ) : null}
      <path
        d="m29 37 3 1 4-1"
        stroke="#995f50"
        strokeWidth="1.3"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="m16 61 9-11 7 5 7-5 9 11"
        fill="none"
        stroke="#ffffff"
        strokeOpacity=".25"
        strokeWidth="2"
      />
    </svg>
  );
}
