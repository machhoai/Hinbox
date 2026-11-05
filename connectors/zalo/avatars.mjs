import { fetchMedia, mediaURL } from "../protocol/media.mjs";

export function avatarURL(raw) {
  const url = new URL(raw.startsWith("//") ? `https:${raw}` : raw);
  // Upgrade old HTTP metadata only to an allowed Zalo HTTPS host.
  if (url.protocol === "http:") url.protocol = "https:";
  return mediaURL(url.href, "zalo");
}
function failure(code) {
  const error = Error("AVATAR_UNAVAILABLE");
  error.avatarCode = code;
  return error;
}
export async function avatarBytes(
  api,
  sourceId,
  scope,
  fetcher = fetch,
  metadata = () => {},
) {
  if (
    typeof sourceId !== "string" ||
    !/^\d{1,30}$/.test(sourceId) ||
    !["user", "group"].includes(scope)
  ) {
    metadata({ clear: false, code: "invalid_identity" });
    return null;
  }
  let profile;
  try {
    if (scope === "group")
      profile = (await api.getGroupInfo(sourceId)).gridInfoMap?.[sourceId];
    else {
      const info = await api.getUserInfo(sourceId);
      profile =
        info.changed_profiles?.[sourceId] ??
        info.changed_profiles?.[`${sourceId}_0`] ??
        info.unchanged_profiles?.[sourceId] ??
        info.unchanged_profiles?.[`${sourceId}_0`];
    }
  } catch (error) {
    throw failure(error?.status === 429 ? "rate_limited" : "metadata_failed");
  }
  if (!profile) {
    metadata({ clear: false, code: "missing_metadata" });
    return null;
  }
  const urls = [
    ...new Set(
      (scope === "group"
        ? [profile.avt, profile.fullAvt]
        : [profile.avatar]
      ).filter((v) => typeof v === "string" && v.trim()),
    ),
  ];
  if (!urls.length) {
    metadata({
      clear: scope === "group" ? profile.avt === "" : profile.avatar === "",
      code: "no_photo",
    });
    return null;
  }
  metadata({ clear: false, code: null });
  let code = "invalid_url";
  for (const raw of urls) {
    let url;
    try {
      url = avatarURL(raw);
    } catch {
      continue;
    }
    try {
      return await fetchMedia(
        url,
        "zalo",
        fetcher,
        AbortSignal.timeout(15000),
        2 * 1024 * 1024,
      );
    } catch {
      code = "download_failed";
    }
  }
  throw failure(code);
}
