import { readFile, mkdir, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
const manifest = JSON.parse(await readFile("package.json", "utf8"));
const javascript = [];
for (const [name, version] of Object.entries({
  ...manifest.dependencies,
  ...manifest.devDependencies,
})) {
  const pkg = JSON.parse(
    await readFile(`node_modules/${name}/package.json`, "utf8"),
  );
  javascript.push({
    name,
    version,
    license: pkg.license ?? null,
    development: !Object.hasOwn(manifest.dependencies, name),
  });
}
const result = spawnSync(
  "cargo",
  [
    "metadata",
    "--locked",
    "--format-version",
    "1",
    "--manifest-path",
    "src-tauri/Cargo.toml",
  ],
  { encoding: "utf8", windowsHide: true, maxBuffer: 20 * 1024 * 1024 },
);
if (result.status !== 0) throw new Error("CARGO_METADATA_FAILED");
const rust = JSON.parse(result.stdout)
  .packages.map(({ name, version, license }) => ({ name, version, license }))
  .sort((a, b) => a.name.localeCompare(b.name));
await mkdir("docs/g1", { recursive: true });
await writeFile(
  "docs/g1/dependencies.json",
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      scope:
        "Direct JS tools/runtime and Cargo metadata resolution; license metadata inventory, not distribution clearance",
      javascript,
      rust,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  JSON.stringify({ javascript: javascript.length, rust: rust.length }),
);
