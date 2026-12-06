import { Zalo } from "zca-js";
import { loadSession } from "../g0/private.mjs";
import { sessionRejected } from "../../connectors/zalo/auth.mjs";

function summarize(entries) {
  if (!Array.isArray(entries)) return null;
  return {
    count: entries.length,
    indefinite: entries.filter((row) => row?.duration === -1).length,
    positiveDuration: entries.filter((row) => Number.isFinite(row?.duration) && row.duration > 0).length,
    numericStart: entries.filter((row) => Number.isFinite(row?.startTime)).length,
    numericSystem: entries.filter((row) => Number.isFinite(row?.systemTime)).length,
  };
}

let stage = "session";
const timeout = setTimeout(() => {
  console.log(JSON.stringify({ stage, status: "timeout" }));
  process.exit(1);
}, 30_000);
try {
  const saved = await loadSession("zalo");
  if (!saved) {
    console.log(JSON.stringify({ stage, status: "missing" }));
    process.exitCode = 1;
  } else {
    stage = "login";
    const api = await new Zalo({ logging: false, checkUpdate: false }).login(saved);
    stage = "getMute";
    const data = await api.getMute();
    const personal = summarize(data?.chatEntries);
    const group = summarize(data?.groupChatEntries);
    const status = personal && group ? "response" : "unexpected_response";
    console.log(JSON.stringify({ stage, status, personal, group }));
    if (status !== "response") process.exitCode = 1;
  }
} catch (error) {
  const status = stage === "login" && sessionRejected(error) ? "session_rejected" : "failed";
  console.log(JSON.stringify({ stage, status }));
  process.exitCode = 1;
} finally {
  clearTimeout(timeout);
}
