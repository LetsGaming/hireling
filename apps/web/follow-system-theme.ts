import type { CSSOptions } from "vite";

type PostcssOptions = Exclude<CSSOptions["postcss"], string | undefined>;

/**
 * The tokens file keys the light theme on `data-theme` only. This repeats that block for
 * a light operating system when no `data-theme` is set, without a second copy of the values.
 */
export const followSystemTheme: NonNullable<PostcssOptions["plugins"]>[number] = {
  postcssPlugin: "follow-system-theme",
  Once(root, { AtRule, Rule }) {
    root.walkRules('[data-theme="light"]', (light) => {
      const rule = new Rule({ selector: ":root:not([data-theme])" });
      rule.append(light.nodes.map((node) => node.clone()));
      const media = new AtRule({ name: "media", params: "(prefers-color-scheme: light)" });
      media.append(rule);
      root.append(media);
    });
  },
};
