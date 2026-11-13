import { avatarURL } from "./avatars.mjs";

export async function lookupPhone(api, phone, signal) {
  if (!/^84[35789][0-9]{8}$/.test(phone)) return { status: "unavailable" };
  try {
    const profile = await api.findUser(phone);
    if (signal.aborted) return { status: "timeout" };
    // The pinned SDK declares uid as a string. A JSON number can lose precision.
    const sourceId = profile?.uid;
    if (
      typeof sourceId !== "string" ||
      !/^[0-9]{1,32}$/.test(sourceId) ||
      /^0+$/.test(sourceId)
    ) {
      return { status: "unavailable" };
    }
    const name =
      [profile.display_name, profile.zalo_name]
        .find(
          (value) =>
            typeof value === "string" &&
            value.trim() &&
            Buffer.byteLength(value) <= 1024 &&
            !/\p{Cc}/u.test(value),
        )
        ?.trim() ?? "";
    let avatarAvailable = false;
    if (typeof profile.avatar === "string" && profile.avatar.length <= 4096) {
      try {
        avatarURL(profile.avatar);
        avatarAvailable = true;
      } catch {
        // The lookup response carries only availability, without a remote URL.
      }
    }
    return { status: "found", sourceId, name, avatarAvailable };
  } catch (error) {
    if (signal.aborted) return { status: "timeout" };
    if (error?.message === "INJECTED_OUTAGE") return { status: "offline" };
    if (error?.name === "ZcaApiError") {
      if (error.message === "Request failed with status code 429")
        return { status: "rate_limited" };
      if (error.message === "Request failed with status code 401")
        return { status: "session_expired" };
    }
    return { status: "unavailable" };
  }
}
