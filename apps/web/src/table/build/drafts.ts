import { computed, inject, type InjectionKey, onBeforeUnmount, reactive, type WritableComputedRef } from "vue";

/** What each part of the open step has typed and not yet added. */
export const STEP_COMMITS: InjectionKey<Set<() => void>> = Symbol("step commits");

const drafts = reactive(new Map<string, string>());

/** Text that is not saved yet. It outlives its step, so that reading a rule does not lose it. */
export function useDraft(key: string): WritableComputedRef<string> {
  return computed({
    get: () => drafts.get(key) ?? "",
    set: (value) => void drafts.set(key, value),
  });
}

/** Runs when the person moves to another step, never merely because the screen went away. */
export function useStepCommit(commit: () => void): void {
  const commits = inject(STEP_COMMITS, undefined);
  commits?.add(commit);
  onBeforeUnmount(() => commits?.delete(commit));
}

export const clearDrafts = (): void => drafts.clear();
