import { expect, it } from "vitest";
import { FIRST_SLOW_ATTEMPT, reconnectDelay } from "../../src/client/backoff";

const delays = (hidden: boolean, random: number) => [0, 1, 2, 3, 4, 20].map((n) => reconnectDelay(n, hidden, random));

it("backs off to a maximum, much further in a hidden tab, and spreads clients out", () => {
  expect(delays(false, 0.5)).toEqual([2_000, 4_000, 8_000, 15_000, 15_000, 15_000]);
  expect(delays(true, 0.5)).toEqual([2_000, 4_000, 8_000, 16_000, 32_000, 300_000]);
  expect(reconnectDelay(0, false, 0)).toBe(1_000);
  expect(reconnectDelay(0, false, 0.999)).toBeCloseTo(3_000, -1);
  expect(FIRST_SLOW_ATTEMPT).toBe(3);
});
