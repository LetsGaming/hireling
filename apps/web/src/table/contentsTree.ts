import type { ContentsNode } from "./rules";

/** Everything below a chapter in order, each with how deep it lies. */
export function below(node: ContentsNode, depth = 1): { node: ContentsNode; depth: number }[] {
  return node.children.flatMap((child) => [{ node: child, depth }, ...below(child, depth + 1)]);
}
