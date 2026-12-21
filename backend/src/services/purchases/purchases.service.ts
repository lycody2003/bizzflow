import mongoose from "mongoose";
import Decimal from "decimal.js";

import Purchase, {
  type PurchaseCurrency,
  type PurchaseDiscountType,
  type PurchasePaymentMethod,
  type PurchaseSupplierSnapshot,
} from "@models/purchase.model";
import Product from "@models/product.model";
import ProductVariant from "@models/product-variant.model";
import InventoryBalance from "@models/inventory-balance.model";
import StockMovement from "@models/stock-movement.model";
import purchaseCounterService from "@services/purchases/purchase-counter.service";
import purchaseCalculation from "@services/purchases/purchase-calculation";
import AppError from "@shared-errors/app.error";
import { isSafeMoneyAmount } from "@shared-helpers/money.helper";

interface PurchaseSupplierInput {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
}

interface PurchaseDiscountInput {
  type: PurchaseDiscountType;
  value: string | number;
}

interface PurchaseItemInput {
  productId: string;
  variantId?: string | null;
  quantity: number;
  unitCost: string | number;
}

interface CreatePurchaseInput {
  supplier?: PurchaseSupplierInput | null;
  supplierInvoiceNumber?: string | null;
  items: PurchaseItemInput[];
  currency: PurchaseCurrency;
  discount?: PurchaseDiscountInput | null;
  notes?: string | null;
}

interface UpdatePurchaseInput extends Partial<CreatePurchaseInput> {}

interface PurchaseFilters {
  status?: "draft" | "completed" | "cancelled";
  search?: string;
  page?: number;
  limit?: number;
}

class PurchasesService {
  private normalizeString(value?: string | null): string | null {
    return value?.trim() || null;
  }

  private normalizeDiscount(
    discount?: PurchaseDiscountInput | null,
  ): PurchaseDiscountInput | null {
    if (!discount) {
      return null;
    }

    return {
      type: discount.type,
      value: String(discount.value),
    };
  }

  private buildSupplierSnapshot(
    supplier?: PurchaseSupplierInput | null,
  ): PurchaseSupplierSnapshot | null {
    if (!supplier) {
      return null;
    }

    const snapshot: PurchaseSupplierSnapshot = {
      name: this.normalizeString(supplier.name),
      phone: this.normalizeString(supplier.phone),
      email: this.normalizeString(supplier.email),
      address: this.normalizeString(supplier.address),
    };

    if (!snapshot.name && !snapshot.phone && !snapshot.email && !snapshot.address) {
      return null;
    }

    return snapshot;
  }

  private async buildPurchaseItems(
    businessId: string,
    inputs: PurchaseItemInput[],
  ) {
    if (!Array.isArray(inputs) || inputs.length === 0) {
      throw new AppError("At least one purchase item is required.", 400);
    }

    const purchaseItems = [];
    const calculationItems = [];

    for (const input of inputs) {
      if (!mongoose.Types.ObjectId.isValid(input.productId)) {
        throw new AppError("Invalid product ID.", 400);
      }

      if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
        throw new AppError("Purchase quantity must be a positive integer.", 400);
      }

      let unitCost: Decimal;

      try {
        unitCost = new Decimal(input.unitCost);
      } catch {
        throw new AppError("Unit cost must be a valid number.", 400);
      }

      if (!unitCost.isFinite() || unitCost.lt(0)) {
        throw new AppError("Unit cost must be a non-negative number.", 400);
      }

      if (!isSafeMoneyAmount(unitCost)) {
        throw new AppError("Unit cost is outside the supported range.", 400);
      }

      const product: any = await Product.findOne({
        _id: input.productId,
        businessId,
        status: "active",
      }).lean();

      if (!product) {
        throw new AppError("Product not found or inactive.", 404);
      }

      let productName: string;
      let variantName: string | null = null;
      let sku: string | null = null;

      if (product.type === "standard") {
        if (input.variantId) {
          throw new AppError("Standard products cannot have a variant.", 400);
        }

        productName = product.name;
        sku = product.sku;
      } else {
        if (!input.variantId) {
          throw new AppError("A product variant is required.", 400);
        }

        if (!mongoose.Types.ObjectId.isValid(input.variantId)) {
          throw new AppError("Invalid variant ID.", 400);
        }

        const variant: any = await ProductVariant.findOne({
          _id: input.variantId,
          productId: product._id,
          businessId,
          status: "active",
        }).lean();

        if (!variant) {
          throw new AppError("Product variant not found or inactive.", 404);
        }

        productName = product.name;
        sku = variant.sku;
        variantName = variant.attributes
          .map(
            (attribute: { name: string; value: string }) =>
              `${attribute.name}: ${attribute.value}`,
          )
          .join(", ");
      }

      purchaseItems.push({
        productId: product._id,
        variantId: input.variantId
          ? new mongoose.Types.ObjectId(input.variantId)
          : null,
        productName,
        variantName,
        sku,
        quantity: input.quantity,
        unitCost: unitCost.toFixed(),
        lineSubtotal: "0",
        lineTotal: "0",
      });

      calculationItems.push({
        quantity: input.quantity,
        unitCost: unitCost.toFixed(),
      });
    }

    return { purchaseItems, calculationItems };
  }

  private async buildPurchaseData(
    businessId: string,
    input: CreatePurchaseInput,
  ) {
    if (!["USD", "KHR"].includes(input.currency)) {
      throw new AppError("Unsupported purchase currency.", 400);
    }

    const supplier = this.buildSupplierSnapshot(input.supplier);
    const { purchaseItems, calculationItems } = await this.buildPurchaseItems(
      businessId,
      input.items,
    );
    const normalizedDiscount = this.normalizeDiscount(input.discount);

    let calculation;

    try {
      calculation = purchaseCalculation.calculate({
        items: calculationItems,
        currency: input.currency,
        discount: normalizedDiscount ?? undefined,
      });
    } catch (error) {
      throw new AppError(
        error instanceof Error ? error.message : "Purchase calculation failed.",
        400,
      );
    }

    const items = purchaseItems.map((item, index) => ({
      ...item,
      unitCost: calculation.items[index].unitCost,
      lineSubtotal: calculation.items[index].lineSubtotal,
      lineTotal: calculation.items[index].lineTotal,
    }));

    const discountSnapshot = normalizedDiscount
      ? {
          type: normalizedDiscount.type,
          value: String(normalizedDiscount.value),
          amount: calculation.discountAmount,
        }
      : null;

    return {
      supplier,
      supplierInvoiceNumber: this.normalizeString(input.supplierInvoiceNumber),
      items,
      currency: input.currency,
      subtotal: calculation.subtotal,
      discount: discountSnapshot,
      discountAmount: calculation.discountAmount,
      grandTotal: calculation.grandTotal,
      notes: this.normalizeString(input.notes),
    };
  }

  async createDraft(
    businessId: string,
    userId: string,
    input: CreatePurchaseInput,
  ) {
    const data = await this.buildPurchaseData(businessId, input);

    return Purchase.create({
      ...data,
      businessId,
      purchaseNumber: null,
      status: "draft",
      createdBy: userId,
    });
  }

  async getAll(businessId: string, filters: PurchaseFilters = {}) {
    const page = Math.max(1, filters.page ?? 1);
    const limit = Math.min(100, Math.max(1, filters.limit ?? 20));

    const query: Record<string, unknown> = { businessId };

    if (filters.status) {
      query.status = filters.status;
    }

    const search = filters.search?.trim();

    if (search) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const searchRegex = new RegExp(escapedSearch, "i");

      query.$or = [
        { purchaseNumber: searchRegex },
        { supplierInvoiceNumber: searchRegex },
        { "supplier.name": searchRegex },
        { "supplier.phone": searchRegex },
        { "supplier.email": searchRegex },
        { "items.productName": searchRegex },
        { "items.sku": searchRegex },
      ];
    }

    const [items, total] = await Promise.all([
      Purchase.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Purchase.countDocuments(query),
    ]);

    return {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getById(businessId: string, purchaseId: string) {
    if (!mongoose.Types.ObjectId.isValid(purchaseId)) {
      throw new AppError("Invalid purchase ID.", 400);
    }

    const purchase = await Purchase.findOne({
      _id: purchaseId,
      businessId,
    });

    if (!purchase) {
      throw new AppError("Purchase not found.", 404);
    }

    return purchase;
  }

  async updateDraft(
    businessId: string,
    purchaseId: string,
    input: UpdatePurchaseInput,
  ) {
    const purchase = await this.getById(businessId, purchaseId);

    if (purchase.status !== "draft") {
      throw new AppError("Only draft purchases can be updated.", 400);
    }

    const mergedInput: CreatePurchaseInput = {
      supplier:
        input.supplier !== undefined
          ? input.supplier
          : purchase.supplier
            ? {
                name: purchase.supplier.name,
                phone: purchase.supplier.phone,
                email: purchase.supplier.email,
                address: purchase.supplier.address,
              }
            : null,
      supplierInvoiceNumber:
        input.supplierInvoiceNumber !== undefined
          ? input.supplierInvoiceNumber
          : purchase.supplierInvoiceNumber,
      items:
        input.items ??
        purchase.items.map((item: any) => ({
          productId: item.productId.toString(),
          variantId: item.variantId?.toString() ?? null,
          quantity: item.quantity,
          unitCost: item.unitCost,
        })),
      currency: input.currency ?? purchase.currency,
      discount:
        input.discount !== undefined
          ? input.discount
          : purchase.discount
            ? {
                type: purchase.discount.type,
                value: purchase.discount.value,
              }
            : null,
      notes: input.notes !== undefined ? input.notes : purchase.notes,
    };

    const data = await this.buildPurchaseData(businessId, mergedInput);

    const updated = await Purchase.findOneAndUpdate(
      { _id: purchase._id, businessId, status: "draft" },
      { $set: data },
      { new: true, runValidators: true },
    );

    if (!updated) {
      throw new AppError(
        "Purchase cannot be updated because its status changed.",
        409,
      );
    }

    return updated;
  }

  async deleteDraft(businessId: string, purchaseId: string) {
    const purchase = await this.getById(businessId, purchaseId);

    if (purchase.status !== "draft") {
      throw new AppError("Only draft purchases can be deleted.", 400);
    }

    const deletion = await Purchase.deleteOne({
      _id: purchase._id,
      businessId,
      status: "draft",
    });

    if (deletion.deletedCount !== 1) {
      throw new AppError(
        "Purchase cannot be deleted because its status changed.",
        409,
      );
    }

    return { id: purchase._id, deleted: true };
  }

  async completePurchase(
    businessId: string,
    userId: string,
    purchaseId: string,
  ) {
    if (!mongoose.Types.ObjectId.isValid(purchaseId)) {
      throw new AppError("Invalid purchase ID.", 400);
    }

    const session = await mongoose.startSession();
    let completed: any;

    try {
      await session.withTransaction(async () => {
        const purchase = await Purchase.findOne({
          _id: purchaseId,
          businessId,
          status: "draft",
        }).session(session);

        if (!purchase) {
          throw new AppError("Draft purchase not found.", 404);
        }

        if (!purchase.items.length) {
          throw new AppError("Purchase has no items to receive.", 400);
        }

        const purchaseNumber = await purchaseCounterService.next(
          businessId,
          session,
        );

        for (const item of purchase.items) {
          const balanceFilter: Record<string, unknown> = {
            businessId: new mongoose.Types.ObjectId(businessId),
            productId: item.productId,
          };

          if (item.variantId) {
            balanceFilter.variantId = item.variantId;
          }

          const balance = await InventoryBalance.findOneAndUpdate(
            balanceFilter,
            { $inc: { quantityOnHand: item.quantity } },
            {
              new: true,
              upsert: true,
              session,
              runValidators: true,
              setDefaultsOnInsert: true,
            },
          );

          if (!balance) {
            throw new AppError(
              `Unable to update stock for ${item.productName}.`,
              500,
            );
          }

          const quantityAfter = balance.quantityOnHand;
          const quantityBefore = quantityAfter - item.quantity;

          await StockMovement.create(
            [
              {
                ...balanceFilter,
                type: "purchase",
                quantity: item.quantity,
                quantityBefore,
                quantityAfter,
                reason: `Purchase ${purchaseNumber} received`,
                performedBy: new mongoose.Types.ObjectId(userId),
                purchaseId: purchase._id,
              },
            ],
            { session },
          );
        }

        const updated = await Purchase.findOneAndUpdate(
          {
            _id: purchase._id,
            businessId,
            status: "draft",
          },
          {
            $set: {
              purchaseNumber,
              status: "completed",
              receivedBy: new mongoose.Types.ObjectId(userId),
              receivedAt: new Date(),
            },
          },
          { new: true, runValidators: true, session },
        );

        if (!updated) {
          throw new AppError(
            "Purchase cannot be received because its status changed.",
            409,
          );
        }

        completed = updated;
      });

      return completed;
    } finally {
      await session.endSession();
    }
  }

  async cancelPurchase(
    businessId: string,
    userId: string,
    purchaseId: string,
    reason: string,
  ) {
    if (!mongoose.Types.ObjectId.isValid(purchaseId)) {
      throw new AppError("Invalid purchase ID.", 400);
    }

    if (!reason?.trim()) {
      throw new AppError("Cancellation reason is required.", 400);
    }

    const session = await mongoose.startSession();
    let cancelled: any;

    try {
      await session.withTransaction(async () => {
        const purchase = await Purchase.findOne({
          _id: purchaseId,
          businessId,
          status: "completed",
        }).session(session);

        if (!purchase) {
          throw new AppError("Completed purchase not found.", 404);
        }

        if (purchase.payments.length) {
          throw new AppError(
            "This purchase has supplier payments recorded and cannot be cancelled.",
            409,
          );
        }

        for (const item of purchase.items) {
          const balanceFilter: Record<string, unknown> = {
            businessId: new mongoose.Types.ObjectId(businessId),
            productId: item.productId,
          };

          if (item.variantId) {
            balanceFilter.variantId = item.variantId;
          }

          const balance = await InventoryBalance.findOneAndUpdate(
            { ...balanceFilter, quantityOnHand: { $gte: item.quantity } },
            { $inc: { quantityOnHand: -item.quantity } },
            { new: true, session },
          );

          if (!balance) {
            throw new AppError(
              `Insufficient stock to cancel this purchase for ${item.productName}${
                item.variantName ? ` (${item.variantName})` : ""
              }. Some items may already have been sold.`,
              409,
            );
          }

          const quantityAfter = balance.quantityOnHand;
          const quantityBefore = quantityAfter + item.quantity;

          await StockMovement.create(
            [
              {
                ...balanceFilter,
                type: "purchase_return",
                quantity: item.quantity,
                quantityBefore,
                quantityAfter,
                reason: `Cancelled purchase ${purchase.purchaseNumber}: ${reason.trim()}`,
                performedBy: new mongoose.Types.ObjectId(userId),
                purchaseId: purchase._id,
              },
            ],
            { session },
          );
        }

        const updated = await Purchase.findOneAndUpdate(
          {
            _id: purchase._id,
            businessId,
            status: "completed",
          },
          {
            $set: {
              status: "cancelled",
              cancelledBy: new mongoose.Types.ObjectId(userId),
              cancelledAt: new Date(),
              cancellationReason: reason.trim(),
            },
          },
          { new: true, runValidators: true, session },
        );

        if (!updated) {
          throw new AppError(
            "Purchase cannot be cancelled because its status changed.",
            409,
          );
        }

        cancelled = updated;
      });

      return cancelled;
    } finally {
      await session.endSession();
    }
  }

  async addPayment(
    businessId: string,
    userId: string,
    purchaseId: string,
    input: {
      amount: string | number;
      method: PurchasePaymentMethod;
      note?: string;
    },
  ) {
    if (!mongoose.Types.ObjectId.isValid(purchaseId)) {
      throw new AppError("Invalid purchase ID.", 400);
    }

    const amount = new Decimal(input.amount);

    if (!amount.isFinite() || amount.lte(0)) {
      throw new AppError("Payment amount must be greater than zero.", 400);
    }

    if (!isSafeMoneyAmount(amount)) {
      throw new AppError("Payment amount is outside the supported range.", 400);
    }

    const session = await mongoose.startSession();
    let result: any;

    try {
      await session.withTransaction(async () => {
        const purchase = await Purchase.findOne({
          _id: purchaseId,
          businessId,
          status: "completed",
        }).session(session);

        if (!purchase) {
          throw new AppError("Completed purchase not found.", 404);
        }

        const paid = purchase.payments.reduce(
          (sum: Decimal, payment: any) => sum.plus(payment.amount),
          new Decimal(0),
        );

        const due = new Decimal(purchase.grandTotal).minus(paid);

        if (amount.gt(due)) {
          throw new AppError(
            "Payment cannot exceed outstanding balance.",
            400,
          );
        }

        purchase.payments.push({
          amount: amount.toFixed(),
          method: input.method,
          note: input.note?.trim() || null,
          paidAt: new Date(),
          paidBy: new mongoose.Types.ObjectId(userId),
        } as any);

        await purchase.save({ session });
        result = purchase;
      });

      return result;
    } finally {
      await session.endSession();
    }
  }
}

export default new PurchasesService();
