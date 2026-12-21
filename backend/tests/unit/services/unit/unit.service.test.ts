import { afterEach, describe, expect, it, vi } from "vitest";

import Unit from "../../../../src/models/unit.model";
import unitService from "../../../../src/services/unit/unit.service";

describe("UnitService search escaping", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("treats regex metacharacters as literal search text", async () => {
    const queryChain = {
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([]),
    };
    const findSpy = vi.spyOn(Unit, "find").mockReturnValue(queryChain as never);
    vi.spyOn(Unit, "countDocuments").mockResolvedValue(0);

    const dangerousSearch = "(a+)+$";

    await unitService.getAll("507f1f77bcf86cd799439011", {
      status: "active",
      search: dangerousSearch,
      page: 1,
      limit: 10,
    });

    const filter = findSpy.mock.calls[0][0] as any;
    const searchRegex = filter.$or[0].name as RegExp;

    expect(searchRegex.test(dangerousSearch)).toBe(true);
    expect(searchRegex.test("aaaa")).toBe(false);
    expect(searchRegex.source).toContain("\\(");
    expect(searchRegex.source).toContain("\\+");
  });
});
