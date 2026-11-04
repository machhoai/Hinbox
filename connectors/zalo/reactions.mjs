// Only identifiers supported by the pinned zca-js Reactions enum.
export const reactionIcons = {
  "👍": "/-strong",
  "❤️": "/-heart",
  "😂": ":>",
  "😮": ":o",
  "😢": ":-((",
  "😡": ":-h",
  "😘": ":-*",
  "🥲": ":')",
  "💩": "/-shit",
  "🌹": "/-rose",
  "💔": "/-break",
  "👎": "/-weak",
  "😍": ";xx",
  "😕": ";-/",
  "😉": ";-)",
  "☀️": "/-li",
  "🎂": "/-bd",
  "💣": "/-bome",
  "👌": "/-ok",
  "✌️": "/-v",
  "🙏": "_()_",
  "👊": "/-punch",
  "🤟": "/-loveu",
  "😎": "b-)",
  "👋": ":-bye",
  "😴": "|-)",
  "👏": ":handclap",
  "🤐": ";-x",
  "🍺": "/-beer",
  "": "",
};
export const emojiByReactionIcon = Object.fromEntries(
  Object.entries(reactionIcons).map(([emoji, icon]) => [icon, emoji]),
);
export async function executeReaction(api, frame, destination, signal) {
  const plan = frame.reactionPlan;
  if (!plan) {
    if (reactionIcons[frame.body] === undefined)
      throw Error("INVALID_REACTION");
    return api.addReaction(reactionIcons[frame.body], destination);
  }
  if (
    typeof plan.remove !== "boolean" ||
    !Number.isInteger(plan.count) ||
    plan.count < 1 ||
    plan.count > 20 ||
    !plan.emoji ||
    reactionIcons[plan.emoji] === undefined ||
    !Array.isArray(plan.restore) ||
    plan.restore.length > 30
  )
    throw Error("INVALID_REACTION");
  if (
    plan.restore.some(
      (r) =>
        !r.emoji ||
        reactionIcons[r.emoji] === undefined ||
        !Number.isInteger(r.count) ||
        r.count < 1 ||
        r.count > 100,
    ) ||
    plan.restore.reduce((sum, r) => sum + r.count, 0) > 100
  )
    throw Error("INVALID_REACTION");
  const steps = plan.remove
    ? [{ emoji: "", count: 1 }, ...plan.restore]
    : [{ emoji: plan.emoji, count: plan.count }];
  let response;
  for (const step of steps)
    for (let i = 0; i < step.count; i++) {
      signal.throwIfAborted();
      response = await api.addReaction(reactionIcons[step.emoji], destination);
    }
  return response;
}
