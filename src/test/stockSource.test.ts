import { describe, it, expect } from "vitest";
import { parseSourceHint } from "@/lib/stockSource";

describe("parseSourceHint", () => {
  it("reads restocks with and without a note", () => {
    expect(parseSourceHint("55 (restock)")).toEqual({ label: "Restock", kind: "restock", note: undefined });
    expect(parseSourceHint("55 (restock: Jaipur (lot 3))")?.note).toBe("Jaipur (lot 3)");
  });
  it("does not mistake a restock note for a dispatch or return", () => {
    expect(parseSourceHint("55 (restock: supplier invoice AB-12)")?.kind).toBe("restock");
  });
  it("still reads dispatches, returns and manual changes", () => {
    expect(parseSourceHint("148 (invoice INV-1001)")?.label).toBe("Dispatch INV-1001");
    expect(parseSourceHint("148 (return RET-1001)")?.label).toBe("Return RET-1001");
    expect(parseSourceHint("148")).toBeNull();
  });
});
