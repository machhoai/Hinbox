import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile, rename, rm } from "node:fs/promises";
import { resolve, join } from "node:path";

export function validateInfo(data, publicKey) {
  if (!data || data.public_key !== publicKey)
    throw new Error("UNRELATED_TRANSFER");
  if (
    !Number.isSafeInteger(data.file_size) ||
    data.file_size <= 0 ||
    data.file_size > 256 * 1024 * 1024
  )
    throw new Error("INVALID_TRANSFER_SIZE");
  if (
    typeof data.encrypted_key !== "string" ||
    data.encrypted_key.length > 4096 ||
    !data.encrypted_key.length
  )
    throw new Error("INVALID_TRANSFER_KEY");
  const url = new URL(data.url);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443") ||
    ![".zalo.me", ".zaloapp.com", ".zadn.vn", ".zaloapp.vn"].some((suffix) =>
      url.hostname.endsWith(suffix),
    )
  )
    throw new Error("UNTRUSTED_TRANSFER_URL");
  if (
    typeof data.checksum_code !== "string" ||
    !/^[a-f\d]{32}$/i.test(data.checksum_code)
  )
    throw new Error("UNSUPPORTED_TRANSFER_CHECKSUM");
  return url;
}

// Download without cookies or redirects. A transfer URL must authorize its own access.
// Never use the upstream file_name as a local path; bytes are sealed before storage.
export async function stageTransfer(
  data,
  publicKey,
  seal,
  signal,
  fetcher = fetch,
  root = resolve(".g35/staging"),
) {
  const url = validateInfo(data, publicKey);
  const response = await fetcher(url, { redirect: "error", signal });
  if (!response.ok || !response.body)
    throw new Error("TRANSFER_DOWNLOAD_FAILED");
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > data.file_size) throw new Error("TRANSFER_SIZE_EXCEEDED");
    chunks.push(chunk);
  }
  if (size !== data.file_size) throw new Error("TRANSFER_SIZE_MISMATCH");
  const bytes = Buffer.concat(chunks);
  if (
    createHash("md5").update(bytes).digest("hex") !==
    data.checksum_code.toLowerCase()
  )
    throw new Error("TRANSFER_CHECKSUM_MISMATCH");
  signal.throwIfAborted();
  await mkdir(root, { recursive: true });
  const id = randomUUID();
  const target = join(root, `${id}.dpapi`);
  const temp = `${target}.tmp`;
  try {
    const sealed = await seal(
      JSON.stringify({
        version: 1,
        info: data,
        bytes: bytes.toString("base64"),
      }),
    );
    signal.throwIfAborted();
    await writeFile(temp, sealed, { flag: "wx", mode: 0o600 });
    await rename(temp, target);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  } finally {
    bytes.fill(0);
  }
  return {
    bytes: size,
    status: "downloaded_encrypted",
    read: false,
    mapped: false,
    imported: false,
  };
}
