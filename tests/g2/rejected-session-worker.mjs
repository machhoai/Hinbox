import { createInterface } from "node:readline";
const input = createInterface({ input: process.stdin });
input.on("line", (line) => {
  if (JSON.parse(line).kind === "start") {
    process.stdout.write(
      JSON.stringify({ version: 2, kind: "status", phase: "auth_required" }) +
        "\n",
      () => process.exit(0),
    );
  }
});
