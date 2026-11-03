import { readFile, writeFile, mkdir } from "node:fs/promises";
const root = "designs/unified-inbox-glass/project";
const data = JSON.parse(await readFile(`${root}/tokens.json`, "utf8"));
const css = [
  "/* UnifiedInbox — generated from design-system tokens.json. Run pnpm design:sync. */",
];
for (const { id } of data.color.themes) {
  css.push(`${id === "light" ? ":root, " : ""}[data-theme="${id}"] {`);
  for (const family of ["color", "shadow"])
    for (const t of data[family]?.tokens ?? []) {
      const value = typeof t.value === "string" ? t.value : t.value[id];
      if (value && /^[A-Za-z0-9_.-]+$/.test(t.name) && !/[;{}<>]/.test(value))
        css.push(`  --${t.name}: ${value};`);
    }
  css.push("}");
}
css.push(":root {");
for (const family of ["spacing", "radius", "blur"])
  for (const t of data[family]?.tokens ?? [])
    css.push(`  --${t.name}: ${t.value};`);
for (const [name, stack] of Object.entries(data.type.families))
  css.push(`  --font-${name}: ${stack};`);
css.push("}");
await mkdir("src/generated", { recursive: true });
await writeFile("src/generated/design-tokens.css", css.join("\n") + "\n");
console.log("Synced design-system tokens → application CSS.");
