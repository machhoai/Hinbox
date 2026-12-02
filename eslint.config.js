import js from "@eslint/js";
import tseslint from "typescript-eslint";
import hooks from "eslint-plugin-react-hooks";
import refresh from "eslint-plugin-react-refresh";
import globals from "globals";
export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "node_modules/**",
      "research/**",
      ".tools/**",
      ".g0/**",
      "src-tauri/**",
      "src/components/liquid-glass/**", // Copied verbatim from the upstream registry.
      "scripts/g0/**",
      "tests/g0/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}", "vite.config.ts"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { "react-hooks": hooks, "react-refresh": refresh },
    rules: {
      ...hooks.configs.recommended.rules,
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],
    },
  },
  {
    files: [
      "connectors/fixture/*.mjs",
      "connectors/zalo/*.mjs",
      "connectors/messenger/*.mjs",
      "connectors/protocol/*.mjs",
      "tests/g2/*.mjs",
      "tests/g3/*.mjs",
      "tests/g35/*.mjs",
      "tests/g4/*.mjs",
      "scripts/g4/*.mjs",
      "scripts/g35/*.mjs",
      "scripts/g1/*.mjs",
      "scripts/design/*.mjs",
    ],
    languageOptions: { globals: globals.node },
  },
);
