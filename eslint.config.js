import js from "@eslint/js";
import pluginVue from "eslint-plugin-vue";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "docs/**", "services/**"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...pluginVue.configs["flat/recommended"],
  {
    files: ["**/*.vue"],
    languageOptions: { parserOptions: { parser: tseslint.parser }, globals: globals.browser },
  },
  { files: ["apps/web/**/*.ts"], languageOptions: { globals: globals.browser } },
  { files: ["apps/web/public/*.js"], languageOptions: { globals: globals.serviceworker } },
  // The seeded tables are known to hold what the specs reach for.
  { files: ["apps/web/e2e/specs/**/*.ts"], rules: { "@typescript-eslint/no-non-null-assertion": "off" } },
  { files: ["apps/api/**/*.ts", "scripts/**", "packages/*/scripts/**", "*.js"], languageOptions: { globals: globals.node } },
);
