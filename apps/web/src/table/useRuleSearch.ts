import { computed, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { words } from "./api";
import type { RuleHit } from "./rules";

const TYPING_MS = 250;

interface Options {
  /** The address of the screen that searches, which holds the question. */
  here: () => string;
  find: (q: string) => Promise<RuleHit[]>;
  /** Nothing is asked while this holds, such as without a connection. */
  blocked?: () => boolean;
}

/** Search as you type. The address holds the question, so that going back shows the same results. */
export function useRuleSearch({ here, find, blocked = () => false }: Options) {
  const route = useRoute();
  const router = useRouter();

  const asked = () => String(route.query["q"] ?? "");
  const query = ref(asked());
  const hits = ref<RuleHit[]>([]);
  /** The question `hits` answers; nothing is called missing before its answer is here. */
  const answered = ref<string>();
  const problem = ref("");

  let latest = 0;
  async function load(q: string) {
    const turn = ++latest;
    problem.value = "";
    if (blocked()) return;
    try {
      const found = await find(q);
      if (turn !== latest) return;
      hits.value = found;
      answered.value = q;
    } catch (error) {
      if (turn === latest) problem.value = words(error);
    }
  }
  const reload = () => load(asked());

  let timer: ReturnType<typeof setTimeout> | undefined;
  watch(query, (typed) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const q = typed.trim();
      if (q !== asked()) void router.replace({ path: here(), query: q ? { q } : {} });
    }, TYPING_MS);
  });
  watch(
    () => (route.path === here() ? JSON.stringify([here(), asked()]) : undefined),
    (now) => {
      if (now === undefined) return;
      const q = asked();
      if (q !== query.value.trim()) query.value = q;
      void load(q);
    },
    { immediate: true },
  );
  onUnmounted(() => clearTimeout(timer));

  const stale = computed(() => answered.value !== asked());
  const settled = computed(() => !stale.value && !problem.value);
  const missing = computed(() => Boolean(asked()) && settled.value && !hits.value.length);
  const announcement = computed(() => {
    if (!asked() || !settled.value) return "";
    return hits.value.length ? `${hits.value.length} found` : "Nothing found";
  });

  return { asked, query, hits, problem, reload, stale, missing, announcement };
}
