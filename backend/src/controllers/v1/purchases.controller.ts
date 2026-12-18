import type { Request, Response, NextFunction } from "express";
import purchasesService from "@services/purchases/purchases.service";
import responseHelper from "@shared-helpers/response.helper";

class PurchasesController {
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const purchase = await purchasesService.createDraft(
        req.auth!.businessId,
        req.auth!.userId,
        res.locals.validated.body,
      );

      return responseHelper.success(
        res,
        "Purchase draft created.",
        purchase,
        201,
      );
    } catch (error) {
      next(error);
    }
  }

  async list(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Purchases retrieved.",
        await purchasesService.getAll(
          req.auth!.businessId,
          res.locals.validated.query,
        ),
      );
    } catch (error) {
      next(error);
    }
  }

  async get(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Purchase retrieved.",
        await purchasesService.getById(
          req.auth!.businessId,
          res.locals.validated.params.id,
        ),
      );
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Draft purchase updated.",
        await purchasesService.updateDraft(
          req.auth!.businessId,
          res.locals.validated.params.id,
          res.locals.validated.body,
        ),
      );
    } catch (error) {
      next(error);
    }
  }

  async remove(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Draft purchase deleted.",
        await purchasesService.deleteDraft(
          req.auth!.businessId,
          res.locals.validated.params.id,
        ),
      );
    } catch (error) {
      next(error);
    }
  }

  async complete(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Purchase received and stock updated.",
        await purchasesService.completePurchase(
          req.auth!.businessId,
          req.auth!.userId,
          res.locals.validated.params.id,
        ),
      );
    } catch (error) {
      next(error);
    }
  }

  async cancel(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Purchase cancelled and stock restored.",
        await purchasesService.cancelPurchase(
          req.auth!.businessId,
          req.auth!.userId,
          res.locals.validated.params.id,
          res.locals.validated.body.reason,
        ),
      );
    } catch (error) {
      next(error);
    }
  }

  async payment(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Payment recorded.",
        await purchasesService.addPayment(
          req.auth!.businessId,
          req.auth!.userId,
          res.locals.validated.params.id,
          res.locals.validated.body,
        ),
      );
    } catch (error) {
      next(error);
    }
  }
}

export default new PurchasesController();
