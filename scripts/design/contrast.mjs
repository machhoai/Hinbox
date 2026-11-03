import { readFile, writeFile, mkdir } from "node:fs/promises";
const tokens = JSON.parse(
  await readFile("designs/unified-inbox-glass/project/tokens.json", "utf8"),
);
function rgb(s) {
  if (s.startsWith("#"))
    return [1, 3, 5]
      .map((i) => parseInt(s.slice(i, i + 2), 16) / 255)
      .concat(s.length === 9 ? parseInt(s.slice(7, 9), 16) / 255 : 1);
  return s
    .match(/[\d.]+/g)
    .map((n, i) => (i < 3 ? Number(n) / 255 : Number(n)));
}
const blend = (a, b) =>
  [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
const luminance = (a) =>
  a
    .slice(0, 3)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) =>
  (Math.max(luminance(a), luminance(b)) + 0.05) /
  (Math.min(luminance(a), luminance(b)) + 0.05);
const results = [];
for (const theme of ["light", "dark"]) {
  const palette = Object.fromEntries(
    tokens.color.tokens.map((t) => [t.name, rgb(t.value[theme])]),
  );
  palette.white = [1, 1, 1, 1];
  const grounds = ["surface", "surface-raised", "selected"];
  for (const ground of ["canvas", "ambient-mint", "ambient-sand"]) {
    palette[`glass-on-${ground}`] = blend(palette.glass, palette[ground]);
    grounds.push(`glass-on-${ground}`);
  }
  for (const text of ["ink", "ink-muted", "ink-subtle"])
    for (const ground of grounds)
      results.push({
        theme,
        foreground: text,
        background: ground,
        ratio: Number(ratio(palette[text], palette[ground]).toFixed(2)),
        minimum: 4.5,
      });
  for (const [fg, bg, min] of [
    ["white", "message-self", 4.5],
    ["on-brand", "brand", 4.5],
    ["messenger-ink", "messenger-surface", 4.5],
    ["zalo-ink", "zalo-surface", 4.5],
    ["danger", "danger-surface", 4.5],
    ...grounds
      .filter((g) => g !== "message-self")
      .flatMap((g) => [
        ["control-border", g, 3],
        ["brand", g, 3],
      ]),
  ])
    results.push({
      theme,
      foreground: fg,
      background: bg,
      ratio: Number(ratio(palette[fg], palette[bg]).toFixed(2)),
      minimum: min,
    });
}
const failures = results.filter((x) => x.ratio < x.minimum);
await mkdir("docs/design", { recursive: true });
await writeFile(
  "docs/design/contrast.json",
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      scope:
        "Token contrast; translucent glass composited over each ambient extreme, not a full WCAG audit",
      failures,
      results,
    },
    null,
    2,
  ) + "\n",
);
console.log(JSON.stringify({ pairs: results.length, failures }, null, 2));
if (failures.length) process.exitCode = 1;
