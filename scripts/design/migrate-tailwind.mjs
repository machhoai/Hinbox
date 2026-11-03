// One-time migration of the captured stylesheet. Kept for an auditable mapping;
// normal development edits Tailwind utilities in src/ui/styles.ts instead.
import postcss from "postcss";
import ts from "typescript";
import { readFile, writeFile, mkdir } from "node:fs/promises";

const source = await readFile(
  ".tools/tailwind-migration/styles.before.css",
  "utf8",
);
const ast = postcss.parse(source);
const entries = {};
const globals = postcss.root();
let order = 0;
const simple = {
  "display:flex": "flex",
  "display:inline-flex": "inline-flex",
  "display:grid": "grid",
  "display:block": "block",
  "display:inline-block": "inline-block",
  "display:none": "hidden",
  "position:relative": "relative",
  "position:absolute": "absolute",
  "position:fixed": "fixed",
  "align-items:center": "items-center",
  "align-items:flex-start": "items-start",
  "align-items:flex-end": "items-end",
  "justify-content:center": "justify-center",
  "justify-content:space-between": "justify-between",
  "justify-content:flex-start": "justify-start",
  "flex-direction:column": "flex-col",
  "flex-wrap:wrap": "flex-wrap",
  "flex:1": "flex-1",
  "flex-shrink:0": "shrink-0",
  "overflow:hidden": "overflow-hidden",
  "overflow:auto": "overflow-auto",
  "overflow-y:auto": "overflow-y-auto",
  "overflow-x:hidden": "overflow-x-hidden",
  "text-align:center": "text-center",
  "text-align:left": "text-left",
  "text-align:right": "text-right",
  "white-space:nowrap": "whitespace-nowrap",
  "white-space:pre-wrap": "whitespace-pre-wrap",
  "text-overflow:ellipsis": "text-ellipsis",
  "pointer-events:none": "pointer-events-none",
  "cursor:pointer": "cursor-pointer",
  "cursor:default": "cursor-default",
  "border:none": "border-0",
  "border:0": "border-0",
  "outline:none": "outline-none",
  "resize:vertical": "resize-y",
};
function utility(d) {
  let value = d.value.trim().replace(/^""$/, "''");
  const candidate =
    simple[d.prop + ":" + value] ??
    `[${d.prop}:${value.replaceAll("_", "\\_").replace(/\s+/g, "_")}]`;
  return candidate + (d.important ? "!" : "");
}
function conditions(node) {
  const result = [];
  for (let p = node.parent; p && p.type !== "root"; p = p.parent) {
    if (p.type === "atrule")
      result.unshift(
        p.name === "supports"
          ? `[@supports_${p.params.replace(/\s+/g, "_")}]:`
          : `[@${p.name}${p.params.replace(/\s+/g, "_")}]:`,
      );
  }
  return result.join("");
}
function appendGlobal(rule) {
  const copy = postcss.rule({ selector: rule.selector });
  const values = [];
  for (const d of rule.nodes ?? [])
    if (d.type === "decl") {
      if (d.prop.startsWith("--")) copy.append(d.clone());
      else values.push(utility(d));
    }
  if (values.length)
    copy.prepend(postcss.atRule({ name: "apply", params: values.join(" ") }));
  let wrapped = copy;
  const ancestors = [];
  for (let p = rule.parent; p && p.type !== "root"; p = p.parent)
    if (p.type === "atrule") ancestors.unshift(p);
  for (const p of ancestors.reverse()) {
    const wrapper = postcss.atRule({ name: p.name, params: p.params });
    wrapper.append(wrapped);
    wrapped = wrapper;
  }
  globals.append(wrapped);
}
ast.walkRules((rule) => {
  if (rule.parent.type === "atrule" && rule.parent.name.includes("keyframes"))
    return;
  for (const selector of postcss.list.comma(rule.selector)) {
    const match = selector.match(/^\.([\w-]+)(.*)$/);
    if (!match) {
      appendGlobal({ ...rule, selector });
      continue;
    }
    const [, name, suffix] = match;
    const resolvedSuffix = suffix.replace(
      /^\.(selected|active)(?=$|[:\s>+~])/,
      "&.$1",
    );
    const variant =
      conditions(rule) +
      (suffix ? `[&${resolvedSuffix.replace(/\s+/g, "_")}]:` : "");
    entries[name] ??= [];
    for (const d of rule.nodes ?? [])
      if (d.type === "decl")
        entries[name].push({
          key: variant + d.prop,
          value: variant + utility(d),
          order: order++,
          specificity: (suffix.match(/[.#[:]/g) ?? []).length,
        });
  }
});
const globalsLayer = postcss.atRule({ name: "layer", params: "base" });
globalsLayer.append(globals.nodes);
const keyframes = [];
ast.walkAtRules(/keyframes/, (node) => keyframes.push(node.toString()));
await mkdir("src/ui", { recursive: true });
await writeFile(
  "src/ui/styles.ts",
  `// Tailwind utilities for the current UI. Semantic keys identify slots; they do not own CSS rules.\n// Entries retain cascade order so compound glass/button variants preserve the original design.\nexport const styles = ${JSON.stringify(entries, null, 2)} as const;\n`,
);
await writeFile(
  "src/styles.css",
  `@import "tailwindcss" source(none);\n@import "./generated/design-tokens.css";\n@source "./";\n@custom-variant dark (&:where([data-theme=dark], [data-theme=dark] *));\n\n${globalsLayer.toString()}\n\n${keyframes.join("\n\n")}\n`,
);
for (const name of process.argv.includes("--styles-only")
  ? []
  : [
      "src/App.tsx",
      "src/components/DesignSystem.tsx",
      "src/components/ConversationPane.tsx",
    ]) {
  let code = await readFile(name, "utf8");
  const file = ts.createSourceFile(
    name,
    code,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const edits = [];
  function visit(node) {
    if (
      ts.isJsxAttribute(node) &&
      node.name.getText(file) === "className" &&
      node.initializer
    ) {
      const init = node.initializer;
      const expression = ts.isStringLiteral(init)
        ? JSON.stringify(init.text)
        : ts.isJsxExpression(init)
          ? init.expression?.getText(file)
          : null;
      if (expression)
        edits.push({
          start: init.getStart(file),
          end: init.end,
          text: `{ui(${expression})}`,
        });
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  for (const e of edits.sort((a, b) => b.start - a.start))
    code = code.slice(0, e.start) + e.text + code.slice(e.end);
  code =
    `import {ui} from '${name === "src/App.tsx" ? "./ui/classes" : "../ui/classes"}';\n` +
    code;
  await writeFile(name, code);
}
console.log(
  JSON.stringify({
    slots: Object.keys(entries).length,
    utilityDeclarations: order,
    globalRules: globalsLayer.nodes.length,
  }),
);
