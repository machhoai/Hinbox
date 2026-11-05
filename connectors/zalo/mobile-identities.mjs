import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { dpapi } from "../../scripts/g0/private.mjs";
import { mobileRunDirectory } from "./paths.mjs";

export function validateNoisedBatch(source, returned) {
  if (!Array.isArray(returned) || returned.length !== source.length)
    throw Error("IDENTITY_RESPONSE_INCOMPLETE");
  const ids = returned.map(String);
  if (
    ids.some((id) => !/^\d{1,20}$/.test(id) || id === "0") ||
    new Set(ids).size !== ids.length
  )
    throw Error("IDENTITY_RESPONSE_INVALID");
  return Object.fromEntries(source.map((id, i) => [id, ids[i]]));
}
export async function resolveMobileIdentities(
  api,
  run,
  signal,
  progress = () => {},
) {
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(run ?? ""))
    throw Error("INVALID_JOB");
  const root = mobileRunDirectory(run);
  const input = JSON.parse(
    await dpapi(
      "unprotect",
      await readFile(resolve(root, "mobile-identities.dpapi"), "utf8"),
    ),
  );
  const own = String(api.getOwnId());
  if (
    input.version !== 1 ||
    input.ownId !== own ||
    ![input.users, input.groups].every(
      (a) =>
        Array.isArray(a) &&
        a.length <= 10000 &&
        a.every((id) => /^\d{1,20}$/.test(id)),
    )
  )
    throw Error("IDENTITY_ACCOUNT_MISMATCH");
  const { apiFactory } = await import(
    new URL("./utils.js", import.meta.resolve("zca-js"))
  );
  const query = apiFactory()((api, ctx, u) => async (field, ids) => {
    signal.throwIfAborted();
    const params = {
      fids: field === "fids" ? ids : [],
      gids: field === "gids" ? ids : [],
    };
    const response = await u.resolve(
      await u.request(
        u.makeURL(api.zpwServiceMap.profile[0] + "/api/znoise", {
          params: u.encodeAES(JSON.stringify(params)),
        }),
      ),
    );
    signal.throwIfAborted();
    return response[field];
  })(api.getContext(), api);
  // Bind both directions of order to independently known own identity before
  // trusting batched responses. Unknown/missing entries cannot shift positions.
  const self = validateNoisedBatch(
    [input.ownShort],
    await query("fids", [input.ownShort]),
  );
  if (self[input.ownShort] !== own) throw Error("IDENTITY_ACCOUNT_MISMATCH");
  const users = {},
    groups = {},
    missing = [];
  for (const [field, source, target, kind] of [
    ["fids", input.users, users, "user"],
    ["gids", input.groups, groups, "group"],
  ]) {
    for (let offset = 0; offset < source.length; offset += 25) {
      signal.throwIfAborted();
      const ids = source.slice(offset, offset + 25);
      let mapped;
      try {
        mapped = validateNoisedBatch(ids, await query(field, ids));
      } catch (error) {
        if (
          ![
            "IDENTITY_RESPONSE_INCOMPLETE",
            "IDENTITY_RESPONSE_INVALID",
          ].includes(error.message)
        )
          throw error;
        mapped = {};
        for (const id of ids) {
          try {
            Object.assign(
              mapped,
              validateNoisedBatch([id], await query(field, [id])),
            );
          } catch (e) {
            if (
              ![
                "IDENTITY_RESPONSE_INCOMPLETE",
                "IDENTITY_RESPONSE_INVALID",
              ].includes(e.message)
            )
              throw e;
            missing.push({ kind, short: id });
          }
        }
      }
      // Reversing the batch must yield the same pairs. A response that sorts or
      // filters inputs instead of preserving order is rejected, never guessed.
      if (Object.keys(mapped).length === ids.length && ids.length > 1) {
        const reverse = validateNoisedBatch(
          [...ids].reverse(),
          await query(field, [...ids].reverse()),
        );
        if (ids.some((id) => mapped[id] !== reverse[id]))
          throw Error("IDENTITY_ORDER_MISMATCH");
      }
      Object.assign(target, mapped);
      await progress();
    }
    if (new Set(Object.values(target)).size !== Object.keys(target).length)
      throw Error("IDENTITY_COLLISION");
  }
  if (users[input.ownShort] !== own) throw Error("IDENTITY_ACCOUNT_MISMATCH");
  const profiles = {},
    titles = {};
  const userIds = Object.values(users);
  for (let i = 0; i < userIds.length; i += 25) {
    signal.throwIfAborted();
    try {
      const result = await api.getUserInfo(userIds.slice(i, i + 25));
      for (const [id, p] of Object.entries(result.changed_profiles ?? {}))
        if (userIds.includes(id))
          profiles[id] = String(p.displayName || p.zaloName || "").slice(
            0,
            256,
          );
    } catch {
      /* IDs remain verified even if optional names are unavailable. */
    }
  }
  const groupIds = Object.values(groups);
  for (let i = 0; i < groupIds.length; i += 20) {
    signal.throwIfAborted();
    try {
      const result = await api.getGroupInfo(groupIds.slice(i, i + 20));
      for (const [id, g] of Object.entries(result.gridInfoMap ?? {}))
        if (groupIds.includes(id))
          titles[id] = String(g.name || "").slice(0, 256);
    } catch {
      /* Left or unavailable groups retain their verified identity. */
    }
  }
  const value = {
    version: 1,
    ownId: own,
    ownShort: input.ownShort,
    users,
    groups,
    profiles,
    titles,
    missing,
    method: "znoise-reverse-verified",
  };
  signal.throwIfAborted();
  await writeFile(
    resolve(root, "mobile-identity-map.dpapi"),
    await dpapi("protect", JSON.stringify(value)),
    { flag: "wx", mode: 0o600 },
  );
  return {
    users: Object.keys(users).length,
    groups: Object.keys(groups).length,
    missing: missing.length,
  };
}
