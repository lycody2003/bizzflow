import type { Request, Response, NextFunction } from "express";

import currencyService from "@services/currency/currency.service";
import responseHelper from "@shared-helpers/response.helper";

class CurrencyController {
  async getSettings(req: Request, res: Response, next: NextFunction) {
    try {
      const settings = await currencyService.getSettings(req.auth!.businessId);

      return responseHelper.success(
        res,
        "Currency settings retrieved successfully.",
        settings,
      );
    } catch (error) {
      next(error);
    }
  }

  async updateSettings(req: Request, res: Response, next: NextFunction) {
    try {
      const settings = await currencyService.updateSettings(
        req.auth!.businessId,
        res.locals.validated.body,
      );

      return responseHelper.success(
        res,
        "Currency settings updated successfully.",
        settings,
      );
    } catch (error) {
      next(error);
    }
  }

  async createExchangeRate(req: Request, res: Response, next: NextFunction) {
    try {
      const rate = await currencyService.createExchangeRate(
        req.auth!.businessId,
        req.auth!.userId,
        res.locals.validated.body,
      );

      return responseHelper.success(
        res,
        "Exchange rate created successfully.",
        rate,
        201,
      );
    } catch (error) {
      next(error);
    }
  }

  async getExchangeRates(req: Request, res: Response, next: NextFunction) {
    try {
      const rates = await currencyService.getExchangeRates(
        req.auth!.businessId,
        res.locals.validated.query,
      );

      return responseHelper.success(
        res,
        "Exchange rate history retrieved successfully.",
        rates,
      );
    } catch (error) {
      next(error);
    }
  }

  async getCurrentExchangeRate(req: Request, res: Response, next: NextFunction) {
    try {
      const rate = await currencyService.getCurrentExchangeRate(
        req.auth!.businessId,
      );

      return responseHelper.success(
        res,
        "Current exchange rate retrieved successfully.",
        rate,
      );
    } catch (error) {
      next(error);
    }
  }
}

export default new CurrencyController();
