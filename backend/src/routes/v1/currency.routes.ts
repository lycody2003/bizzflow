import { Router } from "express";

import currencyController from "@controllers/v1/currency.controller";
import authMiddleware from "@middlewares/auth.middleware";
import csrfMiddleware from "@middlewares/csrf.middleware";
import permissionMiddleware from "@middlewares/permission.middleware";
import validateMiddleware from "@middlewares/validate.middleware";

import {
  createExchangeRateSchema,
  getExchangeRatesSchema,
  updateCurrencySettingsSchema,
} from "@validations/currency.validation";

class CurrencyRoutes {
  public readonly router = Router();

  constructor() {
    this.initializeRoutes();
  }

  private initializeRoutes(): void {
    this.router.use(authMiddleware.authenticate);
    this.router.use(permissionMiddleware.requireOwner);

    this.router.get("/", currencyController.getSettings);

    this.router.patch(
      "/settings",
      csrfMiddleware.protect,
      validateMiddleware.validate(updateCurrencySettingsSchema),
      currencyController.updateSettings,
    );

    this.router.get(
      "/rates/current",
      currencyController.getCurrentExchangeRate,
    );

    this.router.get(
      "/rates",
      validateMiddleware.validate(getExchangeRatesSchema),
      currencyController.getExchangeRates,
    );

    this.router.post(
      "/rates",
      csrfMiddleware.protect,
      validateMiddleware.validate(createExchangeRateSchema),
      currencyController.createExchangeRate,
    );
  }
}

export default new CurrencyRoutes().router;
