import { afterEach, describe, expect, it, vi } from "vitest";

import InvoiceCounter from "@models/invoice-counter.model";
import invoiceCounterService from "./invoice-counter.service";

describe("InvoiceCounterService.next", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("generates a formatted invoice number", async () => {
    const session = {} as never;

    vi.spyOn(InvoiceCounter, "findOneAndUpdate").mockResolvedValue({
      sequence: 1,
    } as never);

    const result = await invoiceCounterService.next(
      "business-1",
      session,
    );

    expect(result).toBe("INV-000001");
  });

  it("formats larger sequences correctly", async () => {
    const session = {} as never;

    vi.spyOn(InvoiceCounter, "findOneAndUpdate").mockResolvedValue({
      sequence: 42,
    } as never);

    const result = await invoiceCounterService.next(
      "business-1",
      session,
    );

    expect(result).toBe("INV-000042");
  });

  it("increments the counter atomically using the provided session", async () => {
    const session = {} as never;

    const counterSpy = vi
      .spyOn(InvoiceCounter, "findOneAndUpdate")
      .mockResolvedValue({ sequence: 5 } as never);

    await invoiceCounterService.next("business-1", session);

    expect(counterSpy).toHaveBeenCalledWith(
      { businessId: "business-1" },
      {
        $inc: { sequence: 1 },
        $setOnInsert: { businessId: "business-1" },
      },
      {
        new: true,
        upsert: true,
        session,
        runValidators: true,
        setDefaultsOnInsert: true,
      },
    );
  });

  it("throws when the counter update returns no document", async () => {
    const session = {} as never;

    vi.spyOn(InvoiceCounter, "findOneAndUpdate").mockResolvedValue(
      null as never,
    );

    await expect(
      invoiceCounterService.next("business-1", session),
    ).rejects.toThrow(
      "Unable to generate invoice number.",
    );
  });
});
