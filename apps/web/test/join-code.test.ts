// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import jsQR from "jsqr";
import { describe, expect, test } from "vitest";
import JoinCode from "../src/table/JoinCode.vue";

const SCALE = 4;

const at = (address: string) => {
  (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(address);
  return mount(JoinCode, { props: { code: "ABC234" } });
};

/** Draws the modules as a camera would see them and reads them back. */
function decode(code: ReturnType<typeof at>): string | undefined {
  const side = Number(code.get("svg").attributes("viewBox")?.split(" ")[2]) * SCALE;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  for (const [, x, y] of code.get("path").attributes("d")?.matchAll(/M(\d+) (\d+)/g) ?? []) {
    for (let dy = 0; dy < SCALE; dy++) {
      for (let dx = 0; dx < SCALE; dx++) {
        const start = ((Number(y) * SCALE + dy) * side + Number(x) * SCALE + dx) * 4;
        pixels.fill(0, start, start + 3);
      }
    }
  }
  return jsQR(pixels, side, side)?.data;
}

describe("the code to join by", () => {
  test("holds the address of the join page with the room code", () => {
    const code = at("http://192.168.1.20:8080/gm");
    expect(decode(code)).toBe("http://192.168.1.20:8080/join?code=ABC234");
    expect(code.text()).not.toContain("Phones cannot reach");
  });

  test.each(["http://localhost:5173/gm", "http://127.0.0.1/gm", "http://[::1]:8080/gm"])(
    "says that phones cannot reach %s",
    (address) => {
      expect(at(address).text()).toContain("Phones cannot reach this code");
    },
  );
});
