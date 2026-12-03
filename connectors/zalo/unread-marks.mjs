const { decodeAES } = await import(
  new URL("./utils.js", import.meta.resolve("zca-js"))
);

function parseMarkData(raw) {
  return JSON.parse(raw, (key, value, context) =>
    key === "id" && typeof value === "number" ? context.source : value,
  );
}

export function normalizeUnreadMarks(data) {
  if (
    !Array.isArray(data?.convsUser) ||
    !Array.isArray(data?.convsGroup) ||
    data.convsUser.length + data.convsGroup.length > 10000
  ) {
    throw Error("INVALID_UNREAD_MARKS");
  }
  const marks = new Map();
  for (const [kind, rows] of [
    ["user", data.convsUser],
    ["group", data.convsGroup],
  ]) {
    for (const { id, ts } of rows) {
      const threadId =
        typeof id === "string"
          ? id
          : Number.isSafeInteger(id)
            ? String(id)
            : "";
      const markedAt = Number(ts);
      if (
        !/^[0-9]{1,64}$/.test(threadId) ||
        !Number.isSafeInteger(markedAt) ||
        markedAt <= 0
      ) {
        throw Error("INVALID_UNREAD_MARK");
      }
      const key = `${kind}:${threadId}`;
      if ((marks.get(key)?.markedAt ?? 0) < markedAt) {
        marks.set(key, { threadId, kind, markedAt });
      }
    }
  }
  return [...marks.values()];
}

export function createUnreadMarkReader(api) {
  // The SDK's getUnreadMark parses provider JSON into Numbers. Read the same
  // endpoint with the SDK transport and preserve the exact digits of IDs.
  api.custom("hinboxUnreadMarks", async ({ ctx, utils, props: signal }) => {
    const url = utils.makeURL(
      `${api.zpwServiceMap.conversation[0]}/api/conv/getUnreadMark`,
      { params: utils.encodeAES("{}") },
    );
    const response = await utils.request(url, { method: "GET", signal });
    if (!response.ok) throw Error("UNREAD_MARK_REQUEST");
    const envelope = await response.json();
    if (
      Number(envelope.error_code) !== 0 ||
      typeof envelope.data !== "string"
    ) {
      throw Error("UNREAD_MARK_RESPONSE");
    }
    const decoded = parseMarkData(decodeAES(ctx.secretKey, envelope.data));
    if (Number(decoded.error_code) !== 0) throw Error("UNREAD_MARK_RESPONSE");
    const data = decoded.data?.data;
    return normalizeUnreadMarks(
      typeof data === "string" ? parseMarkData(data) : data,
    );
  });
  return (signal) => api.hinboxUnreadMarks(signal);
}

export async function clearObservedUnreadMark(api, readMarks, frame, signal) {
  const result = {
    operationId: frame.id,
    state: "failed",
    providerId: null,
    errorCode: "provider_failed",
  };
  const expected = Number(frame.body);
  if (
    !["user", "group"].includes(frame.threadKind) ||
    !/^[0-9]{1,64}$/.test(frame.threadId ?? "") ||
    !Number.isSafeInteger(expected) ||
    expected <= 0
  ) {
    return result;
  }
  try {
    const marks = await readMarks(signal);
    const mark = marks.find(
      ({ threadId, kind }) =>
        threadId === frame.threadId && kind === frame.threadKind,
    );
    if (mark?.markedAt === expected) {
      signal.throwIfAborted();
      result.state = "unknown";
      await api.removeUnreadMark(
        frame.threadId,
        frame.threadKind === "group" ? 1 : 0,
      );
    }
    return { ...result, state: "accepted", errorCode: null };
  } catch {
    return result;
  }
}
