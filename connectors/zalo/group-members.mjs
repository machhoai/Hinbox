const uid = /^[1-9][0-9]{0,31}$/;

function profileName(...values) {
  return (
    values
      .find(
        (value) =>
          typeof value === "string" &&
          value.trim() &&
          Buffer.byteLength(value) <= 1024 &&
          !/\p{Cc}/u.test(value),
      )
      ?.trim() ?? ""
  );
}

export async function fillGroupMemberNames(api, snapshots, cachedName, signal) {
  const missing = new Set();
  for (const { members } of snapshots) {
    for (const member of members) {
      member.name ||= profileName(cachedName(member.sourceId));
      if (!member.name) missing.add(member.sourceId);
    }
  }
  const ids = [...missing].slice(0, 400);
  const names = new Map();
  for (let start = 0; start < ids.length && !signal.aborted; start += 50) {
    const batch = ids.slice(start, start + 50);
    try {
      const result = await api.getGroupMembersInfo(batch);
      for (const id of batch) {
        const profile = result?.profiles?.[id];
        if (profile?.id === id)
          names.set(id, profileName(profile.zaloName, profile.displayName));
      }
    } catch {
      // A missing profile does not invalidate the roster.
    }
  }
  for (const { members } of snapshots)
    for (const member of members)
      member.name ||= names.get(member.sourceId) ?? "";
}

export function zaloGroupMembers(threadId, group) {
  if (!uid.test(threadId) || !group) return null;
  const names = new Map();
  for (const member of Array.isArray(group.currentMems)
    ? group.currentMems
    : []) {
    if (typeof member?.id !== "string" || !uid.test(member.id)) continue;
    names.set(member.id, profileName(member.zaloName, member.dName));
  }
  const versions = Array.isArray(group.memVerList)
    ? group.memVerList.map((value) =>
        typeof value === "string"
          ? /^([1-9][0-9]{0,31})_[0-9]+$/.exec(value)?.[1]
          : undefined,
      )
    : [];
  const declared = group.memberIds?.length ? group.memberIds : versions;
  const totalMember =
    Number.isSafeInteger(group.totalMember) &&
    group.totalMember > 0 &&
    group.totalMember <= 2000 &&
    group.totalMember >= names.size
      ? group.totalMember
      : undefined;
  const complete =
    group.hasMoreMember === 0 &&
    totalMember !== undefined &&
    Array.isArray(declared) &&
    declared.length === totalMember &&
    new Set(declared).size === declared.length &&
    declared.every((id) => typeof id === "string" && uid.test(id)) &&
    [...names.keys()].every((id) => declared.includes(id));
  const ids = complete ? declared : [...names.keys()];
  return {
    threadId,
    complete,
    ...(totalMember === undefined ? {} : { totalMember }),
    members: ids
      .slice(0, 2000)
      .map((sourceId) => ({ sourceId, name: names.get(sourceId) ?? "" })),
  };
}
