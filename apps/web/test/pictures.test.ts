// @vitest-environment happy-dom
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, expect, test, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import EntryPictures from "../src/admin/EntryPictures.vue";
import { picturePath as libraryPicture } from "../src/library/api";
import { acceptWarning } from "../src/library/warning";
import RuleArticle from "../src/table/RuleArticle.vue";
import { picturePath, type RuleView } from "../src/table/rules";

afterEach(() => vi.unstubAllGlobals());

const entry: RuleView = {
  id: "soaked",
  title: "Soaked",
  summary: "Slows you.",
  sections: [],
  connected: [],
  pictures: [{ id: "p1", width: 900, height: 450 }],
};
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }] });

test("an entry shows its pictures, and drops one that cannot be fetched", async () => {
  const app = mount(RuleArticle, { props: { entry }, global: { plugins: [router] } });
  const image = app.get("img");
  expect(image.attributes("src")).toBe("/api/table/pictures/p1");
  expect(image.attributes("alt")).toBe("Picture 1 from the book for Soaked");
  await image.trigger("error");
  expect(app.find("img").exists()).toBe(false);
});

test("the library asks for a picture with the warning it was read under", () => {
  expect(libraryPicture("demo", "p1")).toBe("/api/library/demo/pictures/p1");
  acceptWarning("demo");
  expect(libraryPicture("demo", "p1")).toBe("/api/library/demo/pictures/p1?warned=1");
  expect(picturePath("a/b")).toBe("/api/table/pictures/a%2Fb");
});

test("removing a picture in the review is confirmed first", async () => {
  const remove = vi.fn(async () => true);
  const app = mount(EntryPictures, {
    props: {
      jobId: "j1",
      busy: false,
      remove,
      entry: {
        list: "ruleEntries",
        id: "soaked",
        confidence: "high",
        reason: null,
        page: 1,
        audience: "player",
        status: "pending",
        edited: false,
        body: {},
        pictures: [{ id: "p1", page: 3, width: 900, height: 450 }],
      },
    },
  });
  expect(app.get("img").attributes("src")).toBe("/api/admin/imports/j1/pictures/p1");
  await app.get("button").trigger("click");
  await flushPromises();
  expect(remove).not.toHaveBeenCalled();
  const confirm = app.findAll("button").filter((button) => button.text() === "Remove it");
  await confirm[0]?.trigger("click");
  expect(remove).toHaveBeenCalledWith("p1");
});
