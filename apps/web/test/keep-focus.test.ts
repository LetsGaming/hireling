// @vitest-environment happy-dom
import { expect, test } from "vitest";
import { keepFocus } from "../src/keep-focus.ts";

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

test("focus stays on the page when its control goes, and is left alone while it moves", async () => {
  document.body.innerHTML = `<main><ul><li><button id="gone">Undo</button></li></ul></main><button id="next">Menu</button>`;
  keepFocus();
  const [gone, next, main] = ["#gone", "#next", "main"].map((s) => document.querySelector<HTMLElement>(s) as HTMLElement);

  gone?.focus();
  gone?.closest("li")?.remove();
  await settled();
  expect(document.activeElement).toBe((main as HTMLElement).querySelector("ul"));

  (main as HTMLElement).innerHTML = `<button id="gone">Undo</button>`;
  const again = main?.querySelector<HTMLElement>("#gone") as HTMLElement;
  again.focus();
  // As the browser does it: the control is told where the focus goes, then removed before it arrives.
  again.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: next ?? null }));
  again.blur();
  again.remove();
  await settled();
  expect(document.activeElement).toBe(document.body);
});

test("a step before a rule's numbers is a paragraph of its own", async () => {
  const { paragraphs } = await import("../src/table/rules.ts");
  expect(paragraphs("Basic pattern:\n1:\tDescribe a scene.\n2:\tAnswer.")).toEqual([
    "Basic pattern:",
    "1:\tDescribe a scene.",
    "2:\tAnswer.",
  ]);
});
