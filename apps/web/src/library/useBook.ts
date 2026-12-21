import { computed, onMounted, ref } from "vue";
import { tableApi, words } from "../table/api";

type Books = Awaited<ReturnType<typeof tableApi.systems>>;

/** The name and licence notice of the book in the address. */
export function useBook(system: () => string) {
  const books = ref<Books | null>(null);
  const failed = ref("");

  async function load() {
    failed.value = "";
    try {
      books.value = await tableApi.systems();
    } catch (error) {
      failed.value = words(error);
    }
  }
  onMounted(load);

  const book = computed(() => books.value?.find((item) => item.id === system()));
  const unknown = computed(() => Boolean(books.value) && !book.value);
  return { book, unknown, failed, load };
}
