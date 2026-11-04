import { validateInfo } from "./staging.mjs";

// The provider requires its Web cookie for this one transfer host (PR #269).
// Never attach it to arbitrary URLs, even other hosts in the provider domain.
export function authenticatedTransferFetch(
  ctx,
  publicKey,
  data,
  fetcher = fetch,
) {
  const expected = validateInfo(data, publicKey);
  if (expected.hostname !== "trans-bin.zaloapp.com")
    throw new Error("UNSUPPORTED_AUTHENTICATED_HOST");
  return async (url, options) => {
    if (String(url) !== String(expected)) throw new Error("UNRELATED_DOWNLOAD");
    return fetcher(url, {
      ...options,
      redirect: "error",
      headers: {
        cookie: await ctx.cookie.getCookieString("https://chat.zalo.me/"),
        "User-Agent": ctx.userAgent,
      },
    });
  };
}
