
import type { ClientSession } from "mongoose";

import InvoiceCounter from "@models/invoice-counter.model";
import AppError from "@shared-errors/app.error";

class InvoiceCounterService {
  private formatInvoiceNumber(sequence: number): string {
    return `INV-${String(sequence).padStart(6, "0")}`;
  }

  async next(
    businessId: string,
    session: ClientSession,
  ): Promise<string> {
    try {
      const counter = await InvoiceCounter.findOneAndUpdate(
        { businessId },
        {
          $inc: { sequence: 1 },
          $setOnInsert: { businessId },
        },
        {
          new: true,
          upsert: true,
          session,
          runValidators: true,
          setDefaultsOnInsert: true,
        },
      );

      if (!counter) {
        throw new AppError(
          "Unable to generate invoice number.",
          500,
        );
      }

      return this.formatInvoiceNumber(counter.sequence);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      throw error;
    }
  }
}

export default new InvoiceCounterService();
