import { execFileSync } from "node:child_process";
import {
  mkdir,
  readdir,
  readFile,
  writeFile,
  symlink,
  lstat,
  realpath,
  unlink,
} from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import ts from "typescript";

export const revision = "29d01c4732391cf1b68a6630cd715199ef46348a";
const source = resolve(".g35/upstream/source");
const runtime = resolve(".g35/upstream/runtime");
const git = (...args) =>
  execFileSync("git", args, { stdio: "pipe", windowsHide: true })
    .toString()
    .trim();
await mkdir(resolve(".g35/upstream"), { recursive: true });
try {
  await lstat(join(source, ".git"));
} catch {
  git(
    "clone",
    "--no-checkout",
    "https://github.com/RFS-ADRENO/zca-js.git",
    source,
  );
}
git("-C", source, "fetch", "origin", "refs/pull/269/head");
git("-C", source, "checkout", "--detach", revision);
if (
  git("-C", source, "rev-parse", "HEAD") !== revision ||
  git("-C", source, "status", "--porcelain")
)
  throw new Error("UPSTREAM_NOT_CLEAN_PIN");
async function compile(directory, target) {
  await mkdir(target, { recursive: true });
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const input = join(directory, entry.name);
    if (entry.isDirectory()) await compile(input, join(target, entry.name));
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
      let text = await readFile(input, "utf8");
      // Carry the QR multi-cookie fix already present in the application's runtime.
      // PR #269 predates this fix; splitting Expires dates loses the login session.
      if (entry.name === "utils.ts") {
        const old = 'const splitCookies = setCookieRaw.split(", ");';
        if (!text.includes(old))
          throw new Error("COOKIE_PATCH_CONTEXT_CHANGED");
        text = text.replace(
          old,
          'const splitCookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : setCookieRaw.split(", ");',
        );
      }
      const result = ts.transpileModule(text, {
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
        },
      });
      await writeFile(
        join(target, entry.name.replace(/\.ts$/, ".js")),
        result.outputText,
      );
    }
  }
}
await compile(join(source, "src"), runtime);
await writeFile(
  join(runtime, "package.json"),
  JSON.stringify({ type: "module" }),
);
await writeFile(
  join(runtime, "LICENSE"),
  await readFile(join(source, "LICENSE")),
);
try {
  if ((await lstat(join(runtime, "node_modules"))).isSymbolicLink())
    await unlink(join(runtime, "node_modules"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
await mkdir(join(runtime, "node_modules"), { recursive: true });
const dependencyRoot = dirname(await realpath("node_modules/zca-js"));
for (const name of Object.keys(
  JSON.parse(await readFile("node_modules/zca-js/package.json", "utf8"))
    .dependencies,
)) {
  const target = join(runtime, "node_modules", name);
  try {
    await lstat(target);
  } catch {
    await symlink(
      await realpath(join(dependencyRoot, name)),
      target,
      "junction",
    );
  }
}
const { Zalo } = await import("../../.g35/upstream/runtime/index.js");
if (typeof Zalo !== "function") throw new Error("BUILD_FAILED");
process.stdout.write(`G3.5 runtime ready: ${revision}\n`);
