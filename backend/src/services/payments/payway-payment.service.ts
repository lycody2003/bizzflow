import { randomBytes, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import Decimal from "decimal.js";

import configEnv from "../../configs/env";
import Sale from "../../models/sale.model";
import PaymentTransaction from "../../models/payment-transaction.model";
import InventoryBalance from "@models/inventory-balance.model";
import StockMovement from "@models/stock-movement.model";
import invoiceCounterService from "@services/sales/invoice-counter.service";
import payWayTransactionVerificationService from "./payway-transaction-verification.service";
import payWayCheckoutService, { PayWayPreflightError } from "./payway-checkout.service";
import payWayCloseTransactionService from "./payway-close-transaction.service";
import AppError from "../../shared/errors/app.error";

export interface InitiatePayWayPaymentInput {
  businessId: string;
  saleId: string;
  idempotencyKey: string;
}

export interface PayWayPaymentResult {
  paymentTransactionId: string;
  status: string;
  amount: string;
  currency: string;
  qrString: string | null;
  qrImage: string | null;
  abapayDeeplink: string | null;
  checkoutQrUrl: string | null;
  expiresAt: Date | null;
  merchantTransactionId: string | null;
}

export class PayWayPaymentService {
  async initiatePayment(
    input: InitiatePayWayPaymentInput,
  ): Promise<PayWayPaymentResult> {
    const { businessId, saleId, idempotencyKey } = input;

    if (!mongoose.isValidObjectId(businessId) ||
        !mongoose.isValidObjectId(saleId)) {
      throw new AppError("Invalid business or sale ID.", 400);
    }

    if (
      !idempotencyKey?.trim() ||
      idempotencyKey.length > 128
    ) {
      throw new AppError("A valid idempotency key is required.", 400);
    }

    // 1. Return an existing transaction for an idempotent retry.
    const existing = await PaymentTransaction.findOne({
      businessId,
      idempotencyKey,
    });

    if (existing) {
      if (existing.saleId.toString() !== saleId) {
        throw new AppError(
          "This idempotency key belongs to another sale.",
          409,
        );
      }

      return this.toResult(existing);
    }

    // 2. Load the authoritative sale.
    const sale = await Sale.findOne({
      _id: saleId,
      businessId,
      status: "draft",
    });

    if (!sale) {
      throw new AppError("Draft sale not found.", 404);
    }

    if (sale.payments?.length) {
      throw new AppError(
        "This sale already has a payment.",
        409,
      );
    }

    const amount = Number(sale.grandTotal);

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new AppError("Sale amount must be greater than zero.", 400);
    }

    if (sale.currency !== "USD" && sale.currency !== "KHR") {
      throw new AppError("Unsupported sale currency.", 400);
    }

    // A sale can already be reserved by a checkout that was created
    // before the page was reloaded. Resume that checkout instead of
    // blocking the sale forever. A new client idempotency key is safe
    // here because the reservation is scoped to this business and sale.
    if (sale.paymentReservation?.lockToken) {
      const activeTransaction = await PaymentTransaction.findOne({
        businessId,
        saleId,
        provider: "payway",
        idempotencyKey: sale.paymentReservation.idempotencyKey,
        status: { $in: ["pending", "succeeded"] },
        saleCompletionStatus: { $in: ["pending", "requires_review"] },
      }).sort({ createdAt: -1 });

      if (activeTransaction) {
        return this.toResult(activeTransaction);
      }

      throw new AppError(
        "Another payment attempt is already in progress for this sale.",
        409,
      );
    }

    // 3. Acquire an atomic reservation for this sale.
    const lockToken = randomUUID();

    const reservedSale = await Sale.findOneAndUpdate(
      {
        _id: saleId,
        businessId,
        status: "draft",
        "paymentReservation.lockToken": null,
      },
      {
        $set: {
          paymentReservation: {
            idempotencyKey,
            lockToken,
            createdAt: new Date(),
          },
        },
      },
      { new: true },
    );

    if (!reservedSale) {
      throw new AppError(
        "Another payment attempt is already in progress for this sale.",
        409,
      );
    }

    // Re-read the authoritative values from the atomically locked document.
    // A concurrent draft update may have committed after the initial read but
    // before the reservation was acquired.
    const lockedAmount = Number(reservedSale.grandTotal);
    const lockedCurrency = reservedSale.currency;

    if (
      !Number.isFinite(lockedAmount) ||
      lockedAmount <= 0 ||
      reservedSale.payments?.length
    ) {
      await this.releaseReservation(
        businessId,
        saleId,
        idempotencyKey,
      );
      throw new AppError("Sale amount must be greater than zero.", 400);
    }

    if (lockedCurrency !== "USD" && lockedCurrency !== "KHR") {
      await this.releaseReservation(
        businessId,
        saleId,
        idempotencyKey,
      );
      throw new AppError("Unsupported sale currency.", 400);
    }

    // 4. Generate trusted provider transaction fields.
    const merchantTransactionId =
      `S${Date.now().toString(36)}${randomBytes(3).toString("hex")}`
        .toUpperCase()
        .slice(0, 20);

    const reqTime = new Date()
      .toISOString()
      .replace(/[-:TZ.]/g, "")
      .slice(0, 14);

    let transaction: InstanceType<typeof PaymentTransaction>;

    try {
      transaction = await PaymentTransaction.create({
        businessId,
        saleId,
        provider: "payway",
        amount: mongoose.Types.Decimal128.fromString(
          reservedSale.grandTotal,
        ),
        currency: lockedCurrency,
        status: "pending",
        saleCompletionStatus: "pending",
        idempotencyKey,
        merchantTransactionId,
      });
    } catch (error) {
      // No provider request has been sent yet.
      await Sale.updateOne(
        {
          _id: saleId,
          businessId,
          "paymentReservation.lockToken": lockToken,
        },
        { $set: { paymentReservation: null } },
      );

      throw error;
    }

    // 5. Create the KHQR checkout.
    try {
      const providerResponse =
        await payWayCheckoutService.createCheckout({
          businessId,
          environment: configEnv.PAYWAY_ENVIRONMENT,
          purchase: {
            req_time: reqTime,
            tran_id: merchantTransactionId,
            amount: reservedSale.grandTotal,
            currency: lockedCurrency,
            type: "purchase",
            payment_option: "abapay_khqr",
            lifetime: "15",
          },
        });

      const qrString =
        typeof providerResponse.qrString === "string"
          ? providerResponse.qrString
          : null;

      const qrImage =
        typeof providerResponse.qrImage === "string"
          ? providerResponse.qrImage
          : null;

      const abapayDeeplink =
        typeof providerResponse.abapay_deeplink === "string"
          ? providerResponse.abapay_deeplink
          : null;

      const checkoutQrUrl =
        typeof providerResponse.checkout_qr_url === "string"
          ? providerResponse.checkout_qr_url
          : null;

      const providerTransactionId =
        typeof providerResponse.transaction_id === "string"
          ? providerResponse.transaction_id
          : null;

      transaction.qrString = qrString;
      transaction.qrImage = qrImage;
      transaction.abapayDeeplink = abapayDeeplink;
      transaction.checkoutQrUrl = checkoutQrUrl;
      transaction.expiresAt = new Date(
        Date.now() + 15 * 60 * 1000,
      );
      transaction.providerTransactionId =
        providerTransactionId;

      await transaction.save();

      return this.toResult(transaction);
    } catch (error) {
      if (error instanceof PayWayPreflightError) {
        // The provider request was never sent. Persist failure first,
        // then release only the reservation owned by this request.
        transaction.status = "failed";
        await transaction.save();

        await Sale.updateOne(
          {
            _id: saleId,
            businessId,
            "paymentReservation.lockToken": lockToken,
          },
          {
            $set: {
              paymentReservation: null,
            },
          },
        );

        throw error.originalError;
      }

      // The provider may have received the request. Keep the pending
      // transaction and reservation until reconciliation.
      throw error;
    }
  }


  async cancelPayment(input: {
    businessId: string;
    saleId: string;
    paymentTransactionId: string;
  }): Promise<PayWayPaymentResult> {
    const { businessId, saleId, paymentTransactionId } = input;

    if (
      !mongoose.isValidObjectId(businessId) ||
      !mongoose.isValidObjectId(saleId) ||
      !mongoose.isValidObjectId(paymentTransactionId)
    ) {
      throw new AppError("Invalid payment cancellation identifiers.", 400);
    }

    const transaction = await PaymentTransaction.findOne({
      _id: paymentTransactionId,
      businessId,
      saleId,
      provider: "payway",
    });

    if (!transaction) {
      throw new AppError("PayWay payment transaction not found.", 404);
    }

    if (transaction.saleCompletionStatus === "completed") {
      throw new AppError(
        "This PayWay payment is already completed.",
        409,
      );
    }

    if (transaction.saleCompletionStatus === "requires_review") {
      throw new AppError(
        "This PayWay payment requires review and cannot be cancelled automatically.",
        409,
      );
    }

    if (transaction.status === "cancelled") {
      await this.releaseReservation(
        businessId,
        saleId,
        transaction.idempotencyKey,
      );

      return this.toResult(transaction);
    }

    if (transaction.status !== "pending") {
      throw new AppError(
        "Only pending PayWay payments can be cancelled.",
        409,
      );
    }

    if (!transaction.merchantTransactionId) {
      throw new AppError("PayWay merchant transaction ID is missing.", 409);
    }

    const sale = await Sale.findOne({
      _id: saleId,
      businessId,
      status: "draft",
    });

    if (!sale) {
      throw new AppError("Draft sale not found.", 404);
    }

    if (
      !sale.paymentReservation?.lockToken ||
      sale.paymentReservation.idempotencyKey !== transaction.idempotencyKey
    ) {
      throw new AppError(
        "PayWay payment reservation does not match this transaction.",
        409,
      );
    }

    // Close the QR at PayWay first so it cannot remain payable. If the
    // payment was already captured, closing fails and the local
    // transaction stays pending so it can still be verified.
    await payWayCloseTransactionService.closeTransaction({
      businessId,
      environment: configEnv.PAYWAY_ENVIRONMENT,
      merchantTransactionId: transaction.merchantTransactionId,
    });

    const cancelled = await PaymentTransaction.findOneAndUpdate(
      {
        _id: transaction._id,
        businessId,
        saleId,
        provider: "payway",
        status: "pending",
        saleCompletionStatus: "pending",
      },
      { $set: { status: "cancelled" } },
      { new: true },
    );

    if (!cancelled) {
      const latest = await PaymentTransaction.findOne({
        _id: paymentTransactionId,
        businessId,
        saleId,
      });

      if (latest?.status === "cancelled") {
        await this.releaseReservation(
          businessId,
          saleId,
          latest.idempotencyKey,
        );

        return this.toResult(latest);
      }

      throw new AppError(
        "Payment status changed before it could be cancelled. Check the payment status instead.",
        409,
      );
    }

    await this.releaseReservation(
      businessId,
      saleId,
      cancelled.idempotencyKey,
    );

    return this.toResult(cancelled);
  }

  private async releaseReservation(
    businessId: string,
    saleId: string,
    idempotencyKey: string,
  ): Promise<void> {
    await Sale.updateOne(
      {
        _id: saleId,
        businessId,
        status: "draft",
        "paymentReservation.idempotencyKey": idempotencyKey,
      },
      { $set: { paymentReservation: null } },
    );
  }

  async verifyPayment(input: {
    businessId: string;
    userId: string;
    saleId: string;
    paymentTransactionId: string;
  }) {
    const { businessId, userId, saleId, paymentTransactionId } = input;

    if (
      !mongoose.isValidObjectId(businessId) ||
      !mongoose.isValidObjectId(userId) ||
      !mongoose.isValidObjectId(saleId) ||
      !mongoose.isValidObjectId(paymentTransactionId)
    ) {
      throw new AppError("Invalid payment verification identifiers.", 400);
    }

    let transaction = await PaymentTransaction.findOne({
      _id: paymentTransactionId,
      businessId,
      saleId,
      provider: "payway",
    });

    if (!transaction) {
      throw new AppError("PayWay payment transaction not found.", 404);
    }

    if (transaction.saleCompletionStatus === "completed") {
      return {
        paymentTransactionId: transaction._id.toString(),
        status: transaction.status,
        saleCompletionStatus: transaction.saleCompletionStatus,
        sale: await Sale.findOne({
          _id: saleId,
          businessId,
          status: "completed",
        }),
      };
    }

    if (transaction.saleCompletionStatus === "requires_review") {
      return {
        paymentTransactionId: transaction._id.toString(),
        status: transaction.status,
        saleCompletionStatus: transaction.saleCompletionStatus,
        sale: null,
      };
    }

    if (transaction.status !== "pending" && transaction.status !== "succeeded") {
      throw new AppError(
        "This PayWay transaction cannot be verified in its current state.",
        409,
      );
    }

    // Verify with PayWay only while the local transaction is pending.
    // A previously confirmed payment can resume completion without another
    // provider request.
    if (transaction.status === "pending") {
      if (!transaction.merchantTransactionId) {
        throw new AppError("PayWay merchant transaction ID is missing.", 409);
      }

      const sale = await Sale.findOne({
        _id: saleId,
        businessId,
        status: "draft",
      });

      if (!sale) {
        throw new AppError("Draft sale not found.", 404);
      }

      if (
        !sale.paymentReservation?.lockToken ||
        sale.paymentReservation.idempotencyKey !== transaction.idempotencyKey
      ) {
        throw new AppError(
          "PayWay payment reservation does not match this transaction.",
          409,
        );
      }

      if (sale.payments?.length) {
        throw new AppError("Sale already contains payment records.", 409);
      }

      const providerResponse =
        await payWayTransactionVerificationService.checkTransaction({
          businessId,
          environment: configEnv.PAYWAY_ENVIRONMENT,
          merchantTransactionId: transaction.merchantTransactionId,
        });

      // Pending and unknown provider states never count as successful.
      // PayWay may also return no data for a newly-created transaction
      // (or "transaction not found") while its lookup catches up.
      const providerData = providerResponse.data;

      if (!providerData) {
        return {
          paymentTransactionId: transaction._id.toString(),
          status: transaction.status,
          saleCompletionStatus: transaction.saleCompletionStatus,
          providerPaymentStatus: "PENDING",
          sale: null,
        };
      }

      if (
        providerData.payment_status !== "APPROVED" ||
        providerData.payment_status_code !== 0
      ) {
        return {
          paymentTransactionId: transaction._id.toString(),
          status: transaction.status,
          saleCompletionStatus: transaction.saleCompletionStatus,
          providerPaymentStatus: providerData.payment_status,
          sale: null,
        };
      }

      const expectedAmount = new Decimal(transaction.amount.toString());
      const providerAmount = new Decimal(
        String(providerData.total_amount),
      );
      const providerPaymentAmount = new Decimal(
        String(providerData.payment_amount),
      );

      if (
        !expectedAmount.isFinite() ||
        !providerAmount.isFinite() ||
        !providerPaymentAmount.isFinite() ||
        !expectedAmount.eq(providerAmount) ||
        !expectedAmount.eq(providerPaymentAmount) ||
        providerData.payment_currency !== transaction.currency
      ) {
        throw new AppError(
          "PayWay confirmed payment details that do not match the stored transaction.",
          409,
        );
      }

      // Persist the provider approval before touching inventory. If the
      // process crashes after this update, a retry can resume completion.
      const confirmed = await PaymentTransaction.findOneAndUpdate(
        {
          _id: transaction._id,
          businessId,
          saleId,
          provider: "payway",
          status: "pending",
          saleCompletionStatus: "pending",
        },
        {
          $set: {
            status: "succeeded",
            providerTransactionId: providerResponse.status.tran_id,
            verifiedAt: new Date(),
          },
        },
        { new: true },
      );

      if (confirmed) {
        transaction = confirmed;
      } else {
        const latest = await PaymentTransaction.findOne({
          _id: paymentTransactionId,
          businessId,
          saleId,
          provider: "payway",
        });

        if (!latest || latest.status !== "succeeded") {
          throw new AppError(
            "Payment confirmation could not be persisted. Please retry verification.",
            409,
          );
        }

        transaction = latest;
      }
    }

    if (transaction.saleCompletionStatus === "completed") {
      return {
        paymentTransactionId: transaction._id.toString(),
        status: transaction.status,
        saleCompletionStatus: transaction.saleCompletionStatus,
        sale: await Sale.findOne({
          _id: saleId,
          businessId,
          status: "completed",
        }),
      };
    }

    const session = await mongoose.startSession();
    let completedSale: any;

    try {
      await session.withTransaction(async () => {
        const currentTransaction = await PaymentTransaction.findOne({
          _id: transaction._id,
          businessId,
          saleId,
          provider: "payway",
          status: "succeeded",
          saleCompletionStatus: "pending",
        }).session(session);

        if (!currentTransaction) {
          const latest = await PaymentTransaction.findOne({
            _id: transaction._id,
            businessId,
            saleId,
          }).session(session);

          if (latest?.saleCompletionStatus === "completed") {
            completedSale = await Sale.findOne({
              _id: saleId,
              businessId,
              status: "completed",
            }).session(session);
            return;
          }

          throw new AppError(
            "Confirmed payment is not available for sale completion.",
            409,
          );
        }

        const sale = await Sale.findOne({
          _id: saleId,
          businessId,
          status: "draft",
        }).session(session);

        if (!sale) {
          throw new AppError(
            "Confirmed payment requires review because the draft sale is unavailable.",
            409,
          );
        }

        if (
          !sale.paymentReservation?.lockToken ||
          sale.paymentReservation.idempotencyKey !== currentTransaction.idempotencyKey ||
          sale.payments?.length
        ) {
          throw new AppError(
            "Confirmed payment requires review because the sale reservation changed.",
            409,
          );
        }

        const paymentAmount = new Decimal(currentTransaction.amount.toString());

        if (!paymentAmount.isFinite() || paymentAmount.lte(0)) {
          throw new AppError("Invalid confirmed payment amount.", 409);
        }

        const currentSaleTotal = new Decimal(sale.grandTotal);

        if (
          !currentSaleTotal.isFinite() ||
          !currentSaleTotal.eq(paymentAmount) ||
          sale.currency !== currentTransaction.currency
        ) {
          throw new AppError(
            "Confirmed payment requires review because the sale total changed.",
            409,
          );
        }

        const invoiceNumber = await invoiceCounterService.next(
          businessId,
          session,
        );

        // Reuse the same inventory rules as cash completion.
        for (const item of sale.items) {
          const filter: any = {
            businessId,
            productId: item.productId,
            quantityOnHand: { $gte: item.quantity },
          };

          if (item.variantId) {
            filter.variantId = item.variantId;
          } else {
            filter.variantId = { $exists: false };
          }

          const balance = await InventoryBalance.findOneAndUpdate(
            filter,
            { $inc: { quantityOnHand: -item.quantity } },
            { new: true, session },
          );

          if (!balance) {
            throw new AppError(
              `Insufficient stock for ${item.productName}${
                item.variantName ? ` (${item.variantName})` : ""
              }.`,
              409,
            );
          }

          const after = balance.quantityOnHand;

          await StockMovement.create(
            [
              {
                businessId,
                productId: item.productId,
                ...(item.variantId ? { variantId: item.variantId } : {}),
                type: "sale",
                quantity: item.quantity,
                quantityBefore: after + item.quantity,
                quantityAfter: after,
                reason: `Sale ${invoiceNumber}`,
                performedBy: userId,
                saleId: sale._id,
              },
            ],
            { session },
          );
        }

        const paidAt = currentTransaction.verifiedAt || new Date();

        const updatedSale = await Sale.findOneAndUpdate(
          {
            _id: sale._id,
            businessId,
            status: "draft",
            "paymentReservation.idempotencyKey": currentTransaction.idempotencyKey,
            "paymentReservation.lockToken": { $type: "string", $ne: "" },
          },
          {
            $set: {
              invoiceNumber,
              status: "completed",
              completedBy: new mongoose.Types.ObjectId(userId),
              completedAt: paidAt,
              paymentReservation: null,
            },
            $push: {
              payments: {
                amount: paymentAmount.toFixed(),
                method: "payway",
                note: null,
                paidAt,
                paidBy: null,
                paymentTransactionId: currentTransaction._id,
              },
            },
          },
          {
            new: true,
            runValidators: true,
            session,
          },
        );

        if (!updatedSale) {
          throw new AppError("Sale changed during PayWay completion.", 409);
        }

        const finalized = await PaymentTransaction.findOneAndUpdate(
          {
            _id: currentTransaction._id,
            businessId,
            status: "succeeded",
            saleCompletionStatus: "pending",
          },
          { $set: { saleCompletionStatus: "completed" } },
          { new: true, session },
        );

        if (!finalized) {
          throw new AppError(
            "Unable to finalize the confirmed payment record.",
            409,
          );
        }

        completedSale = updatedSale;
      });
    } catch (error) {
      // Only known business-state conflicts require manual review.
      // Infrastructure and concurrency errors leave the payment resumable.
      const reviewRequired =
        error instanceof AppError &&
        error.statusCode === 409 &&
        (
          error.message.startsWith("Insufficient stock") ||
          error.message.startsWith("Confirmed payment requires review") ||
          error.message === "Invalid confirmed payment amount." ||
          error.message === "Sale changed during PayWay completion."
        );

      if (reviewRequired) {
        await PaymentTransaction.updateOne(
          {
            _id: transaction._id,
            businessId,
            status: "succeeded",
            saleCompletionStatus: "pending",
          },
          { $set: { saleCompletionStatus: "requires_review" } },
        );
      }

      if (!reviewRequired) {
        throw error;
      }
    } finally {
      await session.endSession();
    }

    const finalTransaction = await PaymentTransaction.findOne({
      _id: transaction._id,
      businessId,
      saleId,
    });

    return {
      paymentTransactionId: transaction._id.toString(),
      status: finalTransaction?.status || "succeeded",
      saleCompletionStatus: finalTransaction?.saleCompletionStatus || "completed",
      sale: completedSale ?? null,
    };
  }

  private toResult(
    transaction: InstanceType<typeof PaymentTransaction>,
  ): PayWayPaymentResult {
    return {
      paymentTransactionId: transaction._id.toString(),
      status: transaction.status,
      amount: transaction.amount.toString(),
      currency: transaction.currency,
      qrString: transaction.qrString ?? null,
      qrImage: transaction.qrImage ?? null,
      abapayDeeplink: transaction.abapayDeeplink ?? null,
      checkoutQrUrl: transaction.checkoutQrUrl ?? null,
      expiresAt: transaction.expiresAt ?? null,
      merchantTransactionId:
        transaction.merchantTransactionId ?? null,
    };
  }
}

export default new PayWayPaymentService();
