import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { dpapi } from "../g0/private.mjs";
import { fetchMedia } from "../../connectors/protocol/media.mjs";
const run = process.argv[2];
if (!/^[a-f\d-]{36}$/.test(run ?? "")) throw Error("RUN_ID_REQUIRED");
const root = resolve(".g35/runs", run);
function signature(b) {
  if (
    b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    (b[0] === 255 && b[1] === 216) ||
    b.subarray(0, 6).toString() === "GIF89a" ||
    (b.subarray(0, 4).toString() === "RIFF" &&
      b.subarray(8, 12).toString() === "WEBP")
  )
    return "image";
  if (
    b.subarray(0, 5).toString() === "%PDF-" ||
    b.subarray(0, 2).toString() === "PK"
  )
    return "file";
  if (b.subarray(4, 8).toString() === "ftyp") return "mp4_container";
  if (
    b.subarray(0, 5).toString() === "#!AMR" ||
    b.subarray(0, 3).toString() === "ID3" ||
    (b[0] === 255 && (b[1] & 246) === 240) ||
    b.subarray(0, 4).toString() === "OggS"
  )
    return "audio";
  return "unknown";
}
try {
  const candidate = JSON.parse(
    await dpapi(
      "unprotect",
      await readFile(resolve(root, "media-candidates.dpapi"), "utf8"),
    ),
  );
  const evidence = [];
  for (const [kind, items] of Object.entries(candidate.samples)) {
    for (const item of items) {
      try {
        const bytes = await fetchMedia(
          item.descriptor.url,
          "zalo",
          fetch,
          AbortSignal.timeout(15000),
        );
        const detected = signature(bytes);
        evidence.push({
          kind,
          downloaded: true,
          bytes: bytes.length,
          detected,
          kindVerified: detected === kind,
        });
        bytes.fill(0);
      } catch {
        evidence.push({ kind, downloaded: false, kindVerified: false });
      }
    }
  }
  await writeFile(
    resolve(root, "media-evidence.json"),
    JSON.stringify({ samples: evidence, imported: false }, null, 2),
  );
  process.stdout.write(JSON.stringify({ samples: evidence }) + "\n");
} catch {
  process.stdout.write('{"code":"media_verification_failed"}\n');
  process.exitCode = 1;
}
