import type { PublicDefinition, TestView } from "@hireling/shared";
import type { IconName } from "../components/icons";
import { skillsOf } from "./sheet";
import type { SessionStore } from "./store";

export type Outcome = NonNullable<TestView["outcome"]>;

export const OUTCOMES: { id: Outcome; label: string; word: string; icon: IconName }[] = [
  { id: "passed", label: "Passed", word: "Passed", icon: "ok" },
  { id: "failed", label: "Failed", word: "Failed", icon: "no" },
  { id: "skipped", label: "Skip", word: "Skipped", icon: "skip" },
];

/** What the system lets this test end in, and leaving it open for good. */
export function outcomesFor(definition: PublicDefinition | null, test: string): typeof OUTCOMES {
  const declared: string[] | undefined = definition?.testCategories.find((c) => c.id === test)?.outcomes;
  return OUTCOMES.filter((o) => o.id === "skipped" || (declared?.includes(o.id) ?? true));
}

export function testName(
  definition: PublicDefinition | null,
  test: string,
  skill?: string,
  skillName?: string,
  /** What the GM called it, said before the kind of test it is. */
  name?: string,
): string {
  const kind = definition?.testCategories.find((c) => c.id === test)?.label ?? test;
  const used = skill === undefined ? undefined : (skillsOf(definition).find((s) => s.id === skill)?.label ?? skillName);
  const said = used ? `${kind} (${used})` : kind;
  return name ? `${name}, ${said}` : said;
}

export function record(store: SessionStore, test: TestView, outcome: Outcome): void {
  const name = testName(store.definition, test.test, test.skill, test.skillName, test.name);
  const word = OUTCOMES.find((o) => o.id === outcome)?.word.toLowerCase() ?? outcome;
  store.send({ type: "test.outcome", declared: test.id, outcome }, { done: `${name}: ${word}`, short: name });
}
