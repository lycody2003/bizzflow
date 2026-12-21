import type { QueryFilter } from "mongoose";

import CurrencySettings, {
  type CurrencySettingsDocument,
} from "@models/currency-settings.model";
import ExchangeRate, {
  type ExchangeRateDocument,
} from "@models/exchange-rate.model";
import AppError from "@shared-errors/app.error";
import manualRateProvider from "@services/currency/providers/manual-rate.provider";
import currencyConversion, {
  type CurrencyCode,
} from "@services/currency/currency-conversion";

interface CreateExchangeRateInput {
  rate: number;
  effectiveAt: string;
  note?: string;
}

interface GetExchangeRatesFilters {
  page: number;
  limit: number;
  from?: string;
  to?: string;
}

interface UpdateCurrencySettingsInput {
  timezone?: string;
}

class CurrencyService {
  private handleDatabaseError(error: unknown): never {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      throw new AppError(
        "An exchange rate already exists for this effective time.",
        409,
      );
    }

    throw error;
  }

  async getSettings(
    businessId: string,
  ): Promise<CurrencySettingsDocument> {
    return CurrencySettings.findOneAndUpdate(
      { businessId },
      {
        $setOnInsert: {
          businessId,
          baseCurrency: "USD",
          supportedCurrencies: ["USD", "KHR"],
          timezone: "Asia/Phnom_Penh",
          khrRounding: "nearest_integer",
        },
      },
      {
        upsert: true,
        new: true,
      },
    ) as Promise<CurrencySettingsDocument>;
  }

  async updateSettings(
    businessId: string,
    input: UpdateCurrencySettingsInput,
  ) {
    await this.getSettings(businessId);

    const settings = await CurrencySettings.findOneAndUpdate(
      { businessId },
      { $set: input },
      { new: true, runValidators: true },
    );

    if (!settings) {
      throw new AppError("Currency settings not found.", 404);
    }

    return settings;
  }

  async createExchangeRate(
    businessId: string,
    userId: string,
    input: CreateExchangeRateInput,
  ) {
    try {
      return await ExchangeRate.create({
        businessId,
        baseCurrency: "USD",
        targetCurrency: "KHR",
        rate: input.rate.toString(),
        effectiveAt: new Date(input.effectiveAt),
        provider: manualRateProvider.name,
        createdBy: userId,
        note: input.note,
      });
    } catch (error) {
      return this.handleDatabaseError(error);
    }
  }

  async getExchangeRates(
    businessId: string,
    filters: GetExchangeRatesFilters,
  ) {
    const query: QueryFilter<ExchangeRateDocument> = {
      businessId,
      baseCurrency: "USD",
      targetCurrency: "KHR",
    };

    if (filters.from || filters.to) {
      query.effectiveAt = {};

      if (filters.from) {
        query.effectiveAt.$gte = new Date(filters.from);
      }

      if (filters.to) {
        query.effectiveAt.$lte = new Date(filters.to);
      }
    }

    const skip = (filters.page - 1) * filters.limit;

    const [items, totalItems] = await Promise.all([
      ExchangeRate.find(query)
        .sort({ effectiveAt: -1 })
        .skip(skip)
        .limit(filters.limit),
      ExchangeRate.countDocuments(query),
    ]);

    return {
      items,
      pagination: {
        currentPage: filters.page,
        limit: filters.limit,
        totalItems,
        totalPages: Math.ceil(totalItems / filters.limit),
      },
    };
  }

  async convertAmount(
    businessId: string,
    input: {
      amount: string | number;
      from: CurrencyCode;
      to: CurrencyCode;
      at?: Date;
    },
  ) {
    if (
      !(["USD", "KHR"].includes(input.from) &&
        ["USD", "KHR"].includes(input.to))
    ) {
      throw new AppError("Unsupported currency conversion.", 400);
    }

    let rate = "1";
    let rateEffectiveAt: Date | null = null;

    if (input.from !== input.to) {
      const rateRecord = await this.getCurrentExchangeRate(
        businessId,
        input.at ?? new Date(),
      );

      rate = rateRecord.rate.toString();
      rateEffectiveAt = rateRecord.effectiveAt;
    }

    const convertedAmount = currencyConversion.convert({
      amount: input.amount,
      from: input.from,
      to: input.to,
      rate,
    });

    return {
      amount: input.amount.toString(),
      from: input.from,
      to: input.to,
      convertedAmount,
      exchangeRate: input.from === input.to ? null : rate,
      rateEffectiveAt,
    };
  }

  async getCurrentExchangeRate(businessId: string, at: Date = new Date()) {
    const rate = await ExchangeRate.findOne({
      businessId,
      baseCurrency: "USD",
      targetCurrency: "KHR",
      effectiveAt: { $lte: at },
    }).sort({ effectiveAt: -1 });

    if (!rate) {
      throw new AppError(
        "No effective USD to KHR exchange rate has been configured.",
        404,
      );
    }

    return rate;
  }
}

export default new CurrencyService();
