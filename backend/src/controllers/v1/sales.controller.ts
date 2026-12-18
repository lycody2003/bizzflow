import type { Request, Response, NextFunction } from "express";
import salesService from "@services/sales/sales.service";
import payWayPaymentService from "@services/payments/payway-payment.service";
import salesPdfService from "@services/sales/sales-pdf.service";
import businessService from "@services/business/business.service";
import responseHelper from "@shared-helpers/response.helper";
class SalesController {
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const v = res.locals.validated.body;
      const sale = await salesService.createDraft(
        req.auth!.businessId,
        req.auth!.userId,
        v,
      );
      return responseHelper.success(res, "Draft sale created.", sale, 201);
    } catch (e) {
      next(e);
    }
  }
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Sales retrieved.",
        await salesService.getAll(
          req.auth!.businessId,
          res.locals.validated.query,
        ),
      );
    } catch (e) {
      next(e);
    }
  }
  async invoicePdf(req: Request, res: Response, next: NextFunction) {
    try {
      const sale = await salesService.getById(
        req.auth!.businessId,
        res.locals.validated.params.id,
      );

      if (sale.status !== "completed") {
        throw new Error("Only completed sales can generate an invoice.");
      }

      const business = await businessService.getMyBusiness(
        req.auth!.userId,
        req.auth!.businessId,
      );

      const pdf = await salesPdfService.generateInvoice(
        sale.toObject() as Record<string, any>,
        business,
      );

      const invoiceNumber = String(sale.invoiceNumber || sale._id);
      const safeFilename = invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "_");

      res
        .status(200)
        .type("application/pdf")
        .set(
          "Content-Disposition",
          `attachment; filename="invoice-${safeFilename}.pdf"`,
        )
        .set("Cache-Control", "private, no-store")
        .send(pdf);
    } catch (error) {
      next(error);
    }
  }

  async get(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Sale retrieved.",
        await salesService.getById(
          req.auth!.businessId,
          res.locals.validated.params.id,
        ),
      );
    } catch (e) {
      next(e);
    }
  }
  async update(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Draft sale updated.",
        await salesService.updateDraft(
          req.auth!.businessId,
          res.locals.validated.params.id,
          res.locals.validated.body,
        ),
      );
    } catch (e) {
      next(e);
    }
  }
  async remove(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Draft sale deleted.",
        await salesService.deleteDraft(
          req.auth!.businessId,
          res.locals.validated.params.id,
        ),
      );
    } catch (e) {
      next(e);
    }
  }
  async complete(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = res.locals.validated.params;
      const { method, note } = res.locals.validated.body;

      const sale = await salesService.completeSale(
        req.auth!.businessId,
        req.auth!.userId,
        id,
        { method, note },
      );

      return responseHelper.success(res, "Sale completed.", sale);
    } catch (e) {
      next(e);
    }
  }
  async initiatePayWayPayment(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {
      const { id } = res.locals.validated.params;
      const { idempotencyKey } = res.locals.validated.body;

      const result = await payWayPaymentService.initiatePayment({
        businessId: req.auth!.businessId,
        saleId: id,
        idempotencyKey,
      });

      return responseHelper.success(
        res,
        "PayWay KHQR checkout initiated.",
        result,
        201,
      );
    } catch (error) {
      next(error);
    }
  }

  async verifyPayWayPayment(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {
      const { id } = res.locals.validated.params;
      const { paymentTransactionId } = res.locals.validated.body;

      const result = await payWayPaymentService.verifyPayment({
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        saleId: id,
        paymentTransactionId,
      });

      return responseHelper.success(
        res,
        result.saleCompletionStatus === "completed"
          ? "PayWay payment verified and sale completed."
          : result.saleCompletionStatus === "requires_review"
            ? "PayWay payment confirmed; sale requires review."
            : "PayWay payment verification processed.",
        result,
      );
    } catch (error) {
      next(error);
    }
  }

  async cancelPayWayPayment(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {
      const { id } = res.locals.validated.params;
      const { paymentTransactionId } = res.locals.validated.body;

      const result = await payWayPaymentService.cancelPayment({
        businessId: req.auth!.businessId,
        saleId: id,
        paymentTransactionId,
      });

      return responseHelper.success(
        res,
        "PayWay payment cancelled and the sale is unlocked.",
        result,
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
        await salesService.addPayment(
          req.auth!.businessId,
          req.auth!.userId,
          res.locals.validated.params.id,
          res.locals.validated.body,
        ),
      );
    } catch (e) {
      next(e);
    }
  }
  async cancel(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Sale cancelled and stock restored.",
        await salesService.cancelSale(
          req.auth!.businessId,
          req.auth!.userId,
          res.locals.validated.params.id,
          res.locals.validated.body.reason,
        ),
      );
    } catch (e) {
      next(e);
    }
  }
  async refund(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Refund recorded.",
        await salesService.addRefund(
          req.auth!.businessId,
          req.auth!.userId,
          res.locals.validated.params.id,
          res.locals.validated.body,
        ),
      );
    } catch (e) {
      next(e);
    }
  }
}
export default new SalesController();
