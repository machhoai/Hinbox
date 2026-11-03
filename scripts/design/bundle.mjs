import { build } from "esbuild";
import { build as buildVite } from "vite";
import postcss from "postcss";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const base = "designs/unified-inbox-glass/project/components";
await mkdir(`${base}/lib`, { recursive: true });
const reactGlobal = {
  name: "react-global",
  setup(b) {
    b.onResolve({ filter: /^react$/ }, () => ({
      path: "react",
      namespace: "global",
    }));
    b.onLoad({ filter: /.*/, namespace: "global" }, () => ({
      contents: "module.exports=window.React;",
      loader: "js",
    }));
  },
};
const production = { "process.env.NODE_ENV": '"production"' };
await build({
  stdin: {
    contents: 'import * as React from "react";window.React=React;',
    resolveDir: process.cwd(),
  },
  bundle: true,
  minify: true,
  format: "iife",
  define: production,
  outfile: `${base}/lib/react.js`,
});
await build({
  stdin: {
    contents:
      'import * as ReactDOM from "react-dom/client";window.ReactDOM=ReactDOM;',
    resolveDir: process.cwd(),
  },
  bundle: true,
  minify: true,
  format: "iife",
  define: production,
  plugins: [reactGlobal],
  outfile: `${base}/lib/react-dom.js`,
});
const jsxGlobal = {
  name: "jsx-global",
  setup(b) {
    b.onResolve({ filter: /^react\/jsx-runtime$/ }, () => ({
      path: "jsx",
      namespace: "jsx-global",
    }));
    b.onLoad({ filter: /.*/, namespace: "jsx-global" }, () => ({
      contents:
        "exports.jsx=(type,props,key)=>window.React.createElement(type,{...props,key});exports.jsxs=exports.jsx;exports.Fragment=window.React.Fragment;",
      loader: "js",
    }));
  },
};
await build({
  entryPoints: ["src/components/DesignSystem.tsx"],
  bundle: true,
  minify: true,
  format: "iife",
  globalName: "UnifiedInbox",
  jsx: "automatic",
  define: production,
  plugins: [reactGlobal, jsxGlobal],
  banner: {
    js: '/* @ds-bundle: {"format":4,"namespace":"UnifiedInbox","components":[{"name":"Avatar"},{"name":"ActionButton"},{"name":"GlassPanel"},{"name":"ThemeSwitcher"},{"name":"ConversationRow"},{"name":"MessageBubble"}]} */',
  },
  outfile: `${base}/bundle.js`,
});
// Compile the same Tailwind pipeline as the app; browsers cannot consume @apply.
const compiled = await buildVite({
  build: { write: false, cssCodeSplit: false, minify: false },
  logLevel: "error",
});
const outputs = (Array.isArray(compiled) ? compiled : [compiled]).flatMap(
  (result) => ("output" in result ? result.output : []),
);
const stylesheet = outputs.find(
  (item) => item.type === "asset" && item.fileName.endsWith(".css"),
);
if (!stylesheet || stylesheet.type !== "asset")
  throw new Error("DESIGN_STYLESHEET_MISSING");
await mkdir("designs/unified-inbox-glass/project/fonts", { recursive: true });
for (const asset of outputs.filter(
  (x) => x.type === "asset" && x.fileName.endsWith(".woff2"),
)) {
  await writeFile(
    "designs/unified-inbox-glass/project/fonts/" +
      asset.fileName.split("/").pop(),
    asset.source,
  );
}
const css = postcss.parse(
  String(stylesheet.source).replaceAll("/assets/", "../../fonts/"),
);
const tokens = JSON.parse(
  await readFile("designs/unified-inbox-glass/project/tokens.json", "utf8"),
);
const names = new Set(
  ["color", "spacing", "radius", "blur", "shadow"].flatMap((family) =>
    (tokens[family]?.tokens ?? []).map((token) => "--" + token.name),
  ),
);
for (const name of Object.keys(tokens.type.families))
  names.add("--font-" + name);
// The editor preloads tokens.css: keep it authoritative for preview token edits.
css.walkRules((rule) => {
  if (rule.selector.includes(":root") || rule.selector.includes("[data-theme"))
    rule.walkDecls((decl) => {
      if (names.has(decl.prop)) decl.remove();
    });
});
await writeFile(`${base}/bundle.css`, css.toString());
console.log(
  "Built six live React component previews with local React 19 runtime.",
);
