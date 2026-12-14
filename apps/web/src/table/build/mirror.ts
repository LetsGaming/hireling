import { type Ref, ref, watch } from "vue";

/**
 * A copy of a list on the sheet that several controls change. A command carries the whole list, so
 * the next one has to start from what was last sent, not from a view that has not arrived yet.
 */
export function mirror<T>(saved: () => T): Ref<T> {
  const copy = (): T => JSON.parse(JSON.stringify(saved())) as T;
  const local = ref(copy()) as Ref<T>;
  watch(
    () => JSON.stringify(saved()),
    () => (local.value = copy()),
  );
  return local;
}
