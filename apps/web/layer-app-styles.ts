import type { CSSOptions } from "vite";

type PostcssOptions = Exclude<CSSOptions["postcss"], string | undefined>;

/**
 * Puts every style of the app into one cascade layer. A design's stylesheet has no layer, so its rules
 * win over the app's whatever their selectors weigh. Order and weight among the app's own rules stay.
 */
export const layerAppStyles: NonNullable<PostcssOptions["plugins"]>[number] = {
  postcssPlugin: "layer-app-styles",
  Once(root, { AtRule }) {
    // These two are only valid ahead of everything else.
    const moved = root.nodes.filter((node) => !(node.type === "atrule" && ["charset", "import"].includes(node.name)));
    if (!moved.length) return;
    const layer = new AtRule({ name: "layer", params: "app" });
    layer.append(moved);
    root.append(layer);
  },
};
