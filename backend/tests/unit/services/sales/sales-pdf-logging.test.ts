import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  launch: vi.fn(),
}));

vi.mock("playwright", () => ({
  chromium: {
    launch: mocks.launch,
  },
}));

import salesPdfService from "../../../../src/services/sales/sales-pdf.service";

describe("invoice PDF logging privacy", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it("does not log invoice DOM snapshots or browser console contents", async () => {
    const handlers: Record<string, (value: any) => void> = {};
    const page = {
      setDefaultTimeout: vi.fn(),
      on: vi.fn((event: string, handler: (value: any) => void) => {
        handlers[event] = handler;
      }),
      addInitScript: vi.fn().mockResolvedValue(undefined),
      goto: vi.fn().mockResolvedValue(undefined),
      waitForFunction: vi.fn().mockResolvedValue(true),
      waitForSelector: vi.fn().mockResolvedValue(undefined),
      evaluate: vi.fn(async (callback: () => unknown) => {
        const source = callback.toString();

        if (source.includes("dataset.invoiceError")) {
          return undefined;
        }

        if (source.includes("bodyHeight")) {
          return {
            bodyHeight: 1000,
            documentHeight: 1000,
            invoiceHeight: 900,
            invoiceBottom: 900,
          };
        }

        return undefined;
      }),
      addStyleTag: vi.fn().mockResolvedValue(undefined),
      emulateMedia: vi.fn().mockResolvedValue(undefined),
      pdf: vi.fn().mockResolvedValue(Buffer.from("%PDF-1.4 test")),
    };
    const context = {
      newPage: vi.fn().mockResolvedValue(page),
      close: vi.fn().mockResolvedValue(undefined),
    };
    const browser = {
      newContext: vi.fn().mockResolvedValue(context),
      close: vi.fn().mockResolvedValue(undefined),
    };

    mocks.launch.mockResolvedValue(browser);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);

    const pdf = await salesPdfService.generateInvoice(
      { _id: "sale-1", status: "completed" },
      { name: "Acme" },
    );

    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");

    handlers.console?.({
      type: () => "error",
      text: () => "Customer Jane Doe, jane@example.com, +855 12 345 678",
    });

    const errorOutput = errorSpy.mock.calls
      .flat()
      .map((value) => String(value))
      .join(" ");

    expect(errorOutput).not.toContain("Jane Doe");
    expect(errorOutput).not.toContain("jane@example.com");
    expect(
      logSpy.mock.calls.flat().map((value) => String(value)).join(" "),
    ).not.toMatch(/Jane Doe|jane@example\.com|bodyText|bodyHTML|invoiceHTML/);

    const evaluatedSource = page.evaluate.mock.calls
      .map(([callback]) => String(callback))
      .join("\n");

    expect(evaluatedSource).not.toMatch(/bodyText|bodyHTML|invoiceHTML|innerText/);
  });
});
