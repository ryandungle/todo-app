import { describe, expect, it } from "vitest";
import { accessLostByMerge } from "../../src/client/mergeAccess";

const people = (...ids: string[]) => ids.map((userId) => ({ userId }));

describe("accessLostByMerge", () => {
  it("counts source members who aren't in the target", () => {
    expect(accessLostByMerge(people("me"), [{ name: "A", members: people("me", "bo") }])).toEqual({
      count: 1,
      listNames: ["A"],
    });
  });

  it("ignores people who are in both", () => {
    expect(accessLostByMerge(people("me", "bo"), [{ name: "A", members: people("me", "bo") }])).toEqual({
      count: 0,
      listNames: [],
    });
  });

  it("counts a person in several sources once, and names only the lists that lose someone", () => {
    const sources = [
      { name: "A", members: people("me", "bo") },
      { name: "B", members: people("me", "bo", "cy") },
      { name: "C", members: people("me", "di") },
    ];
    expect(accessLostByMerge(people("me", "di"), sources)).toEqual({ count: 2, listNames: ["A", "B"] });
  });
});
