import { chromium } from "playwright";
import configEnv from "@configs/env";
import AppError from "@shared-errors/app.error";

interface InvoiceRenderPayload {
  sale: Record<string, unknown>;
  business: Record<string, unknown>;
}

class SalesPdfService {
  async generateInvoice(
    sale: Record<string, any>,
    business: Record<string, unknown>,
  ): Promise<Buffer> {
    if (sale.status !== "completed") {
      throw new AppError("Only completed sales can generate an invoice.", 409);
    }

    const browser = await chromium.launch({ headless: true });

    try {
      const context = await browser.newContext({
        viewport: { width: 1200, height: 1600 },
        deviceScaleFactor: 1,
      });

      try {
        const page = await context.newPage();
        page.setDefaultTimeout(20_000);

        // Capture browser-side failures to identify why Vue does not render.
        page.on("console", (message) => {
          if (message.type() === "error") {
            console.error("[Invoice Browser Console]", message.text());
          }
        });

        page.on("pageerror", (error) => {
          console.error("[Invoice Browser Page Error]", error);
        });

        page.on("requestfailed", (request) => {
          console.error(
            "[Invoice Browser Request Failed]",
            request.url(),
            request.failure()?.errorText,
          );
        });

        page.on("response", (response) => {
          if (response.status() >= 400) {
            console.error(
              "[Invoice Browser HTTP Error]",
              response.status(),
              response.url(),
            );
          }
        });

        const payload: InvoiceRenderPayload = JSON.parse(
          JSON.stringify({ sale, business }),
        );

        await page.addInitScript((invoicePayload) => {
          (
            window as Window & {
              __BIZZFLOW_INVOICE__?: typeof invoicePayload;
            }
          ).__BIZZFLOW_INVOICE__ = invoicePayload;
        }, payload);

        await page.goto(`${configEnv.FRONTEND_URL}/internal/invoice-render`, {
          waitUntil: "domcontentloaded",
          timeout: 30_000,
        });

        await page.waitForFunction(
          () =>
            document.documentElement.dataset.invoiceReady === "true" ||
            Boolean(document.documentElement.dataset.invoiceError),
          undefined,
          { timeout: 20_000 },
        );

        const renderError = await page.evaluate(
          () => document.documentElement.dataset.invoiceError,
        );

        if (renderError) {
          const diagnostics = await page.evaluate(() => ({
            url: window.location.href,
            title: document.title,
            bodyText: document.body?.innerText?.slice(0, 3000) || "",
            bodyHtml: document.body?.innerHTML?.slice(0, 6000) || "",
            invoiceCount: document.querySelectorAll(".invoice").length,
            payloadAvailable: Boolean(
              (
                window as Window & {
                  __BIZZFLOW_INVOICE__?: unknown;
                }
              ).__BIZZFLOW_INVOICE__,
            ),
            appHtml:
              document.querySelector("#__nuxt")?.innerHTML?.slice(0, 6000) ||
              "",
          }));

          console.error(
            "[Invoice Render Diagnostics]",
            JSON.stringify(diagnostics, null, 2),
          );

          throw new Error(
            `Invoice rendering failed: ${renderError}. ` +
              `Browser URL: ${diagnostics.url}. ` +
              `Page title: ${diagnostics.title}. ` +
              `Body: ${diagnostics.bodyText}`,
          );
        }

        // Independently verify that the invoice exists and has visible content.
        await page.waitForSelector(".invoice", { state: "visible" });

        await page.waitForFunction(() => {
          const element = document.querySelector(".invoice");
          if (!element) return false;

          const rect = element.getBoundingClientRect();

          return (
            rect.width > 0 &&
            rect.height > 0 &&
            Boolean(element.textContent?.trim())
          );
        });

        await page.evaluate(async () => {
          await document.fonts.ready;

          const images = Array.from(document.images);
          await Promise.all(
            images.map(async (image) => {
              if (image.complete) return;
              await new Promise<void>((resolve) => {
                image.addEventListener("load", () => resolve(), { once: true });
                image.addEventListener("error", () => resolve(), {
                  once: true,
                });
              });
            }),
          );
        });

        const renderSnapshot = await page.evaluate(() => {
          const invoice = document.querySelector(".invoice");

          return {
            url: window.location.href,
            title: document.title,
            bodyText: document.body.innerText,
            invoiceExists: Boolean(invoice),
            invoiceText: invoice?.textContent?.trim() || null,
            invoiceHTML: invoice?.innerHTML || null,
            bodyHTML: document.body.innerHTML.slice(0, 10000),
          };
        });

        console.log(
          "[INVOICE FINAL RENDER SNAPSHOT]",
          JSON.stringify(renderSnapshot, null, 2),
        );

        await page.emulateMedia({ media: "screen" });

        // Clean up the rendering document before PDF pagination.
        await page.addStyleTag({
          content: `
            html,
            body,
            #__nuxt,
            .invoice-render {
              height: auto !important;
              min-height: 0 !important;
              max-height: none !important;
              overflow: visible !important;
            }

            #nuxt-devtools-container,
            nuxt-devtools-inspect-panel,
            #vue-tracer-overlay {
              display: none !important;
            }

            .invoice-render {
              margin: 0 !important;
              padding: 0 !important;
            }

            .invoice {
              margin-bottom: 0 !important;
            }
          `,
        });

        // Wait for the layout to settle after applying the cleanup.
        await page.evaluate(
          () => new Promise<void>((resolve) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => resolve())
            )
          )
        );

        const pageMetrics = await page.evaluate(() => ({
          bodyHeight: document.body.scrollHeight,
          documentHeight: document.documentElement.scrollHeight,
          invoiceHeight: document.querySelector(".invoice")?.getBoundingClientRect().height,
          invoiceBottom: document.querySelector(".invoice")?.getBoundingClientRect().bottom,
        }));

        console.log("[Invoice PDF Page Metrics]", JSON.stringify(pageMetrics));

        const pdf = await page.pdf({
          format: "A4",
          printBackground: true,
          preferCSSPageSize: true,
          margin: {
            top: "10mm",
            right: "10mm",
            bottom: "10mm",
            left: "10mm",
          },
        });

        return Buffer.from(pdf);
      } finally {
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }
}

export default new SalesPdfService();
