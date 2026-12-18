import type { ClientSession } from "mongoose";

import PurchaseCounter from "@models/purchase-counter.model";
import AppError from "@shared-errors/app.error";

class PurchaseCounterService {
  async next(businessId: string, session: ClientSession): Promise<string> {
    const counter = await PurchaseCounter.findOneAndUpdate(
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
      throw new AppError("Unable to generate purchase number.", 500);
    }

    return `PO-${String(counter.sequence).padStart(6, "0")}`;
  }
}

export default new PurchaseCounterService();
