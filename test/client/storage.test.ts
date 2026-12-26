import { afterEach, describe, expect, it, vi } from "vitest";
import { storage } from "../../src/client/storage";

afterEach(() => vi.unstubAllGlobals());

const blocked = () => {
  throw new Error("SecurityError");
};

describe("storage", () => {
  it("reads and writes through to localStorage", () => {
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => data.set(k, v),
      removeItem: (k: string) => data.delete(k),
    });
    storage.set("k", "v");
    expect(storage.get("k")).toBe("v");
    storage.remove("k");
    expect(storage.get("k")).toBeNull();
  });

  it("never throws when storage is blocked", () => {
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });
    expect(storage.get("k")).toBeNull();
    expect(() => storage.set("k", "v")).not.toThrow();
    expect(() => storage.remove("k")).not.toThrow();
  });
});
