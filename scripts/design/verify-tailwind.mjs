/* global window, document, getComputedStyle */
import { chromium } from "playwright-core";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const baseline = await readFile(
  ".tools/tailwind-migration/styles.before.css",
  "utf8",
);
const browser = await chromium.launch({ channel: "msedge", headless: true });
const results = [];
try {
  for (const theme of ["light", "dark"])
    for (const width of [1240, 980]) {
      const page = await browser.newPage({ viewport: { width, height: 850 } });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(
        ({ theme }) => {
          window.isTauri = true;
          localStorage.setItem("unified-inbox.theme.v1", theme);
          const conversation = {
            id: "fixture-ui",
            platform: "messenger",
            title: "An · mẫu",
            preview: "Tin mẫu để kiểm tra giao diện",
            updatedAt: 1793667960000,
            unread: 0,
            kind: "user",
            fixture: true,
          };
          window.__TAURI_INTERNALS__ = {
            metadata: {
              currentWindow: { label: "main" },
              currentWebview: { label: "main" },
            },
            invoke: async (command) => {
              if (command === "get_snapshot")
                return {
                  version: 1,
                  schemaVersion: 1,
                  conversations: [conversation],
                  storageMode: "sqlite_plaintext_dpapi_secrets",
                  fixtureCount: 1,
                };
              if (command === "get_messages")
                return [
                  {
                    id: "m1",
                    body: "Nội dung kiểm tra Tailwind.",
                    sourceTime: 1793667960000,
                    selfSent: false,
                    contentType: "text",
                    fixture: true,
                  },
                ];
              if (command === "get_draft") return "";
              return null;
            },
          };
        },
        { theme },
      );
      await page.goto("http://127.0.0.1:1420/");
      await page.getByRole("button", { name: /An · mẫu/ }).click();
      await page.getByText("Nội dung kiểm tra Tailwind.").waitFor();
      await page.addStyleTag({
        content:
          "*,*::before,*::after{animation:none!important;transition:none!important}",
      });
      const snapshot = () =>
        page.evaluate(() =>
          Array.from(
            document.querySelectorAll(
              "main button,main input,main textarea,main h1,main h2,main p,.app-shell,.rail,.app-header,.inbox-sidebar,.conversation-pane,.conversation-header,.timeline,.composer,.bubble,.theme-switcher",
            ),
          ).map((element, index) => {
            const style = getComputedStyle(element),
              box = element.getBoundingClientRect();
            return {
              index,
              label: element.classList[0] ?? element.tagName,
              properties: Object.fromEntries(
                [
                  "display",
                  "position",
                  "color",
                  "background-color",
                  "font-size",
                  "font-weight",
                  "padding",
                  "margin",
                  "border-radius",
                  "box-shadow",
                  "backdrop-filter",
                  "gap",
                  "flex-direction",
                ].map((key) => [key, style.getPropertyValue(key)]),
              ),
              width: box.width,
              height: box.height,
            };
          }),
        );
      const migrated = await snapshot();
      await mkdir(".g1/tailwind", { recursive: true });
      await page.screenshot({ path: `.g1/tailwind/${theme}-${width}.png` });
      await page.addStyleTag({
        content: baseline.replace(/^@import[^;]+;/, ""),
      });
      const original = await snapshot();
      const differences = [];
      for (let i = 0; i < migrated.length; i++) {
        const a = migrated[i],
          b = original[i];
        if (!b) throw new Error("DOM changed during style comparison");
        for (const [property, value] of Object.entries(a.properties))
          if (value !== b.properties[property])
            differences.push({
              label: a.label,
              property,
              tailwind: value,
              original: b.properties[property],
            });
        for (const key of ["width", "height"])
          if (Math.abs(a[key] - b[key]) > 0.6)
            differences.push({
              label: a.label,
              property: key,
              tailwind: a[key],
              original: b[key],
            });
      }
      results.push({
        theme,
        width,
        nodes: migrated.length,
        errors,
        differences,
      });
      await page.close();
    }
  await mkdir("docs/design", { recursive: true });
  await writeFile(
    "docs/design/tailwind-verification.json",
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        scope:
          "Browser fixture and computed-style comparison against pre-migration stylesheet; native verification separate",
        results,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    JSON.stringify(
      results.map((x) => ({
        theme: x.theme,
        width: x.width,
        nodes: x.nodes,
        errors: x.errors,
        differences: x.differences,
      })),
      null,
      2,
    ),
  );
  if (results.some((x) => x.errors.length || x.differences.length))
    process.exitCode = 1;
} finally {
  await browser.close();
}
