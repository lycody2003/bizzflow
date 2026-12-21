import mongoose from "mongoose";

import Sale, {
  type SalesCurrency,
  type SalesDiscountType,
  type SaleDiscountSnapshot,
} from "@models/sale.model";
import Product from "@models/product.model";
import ProductVariant from "@models/product-variant.model";
import Customer from "@models/customer.model";
import InventoryBalance from "@models/inventory-balance.model";
import StockMovement from "@models/stock-movement.model";
import invoiceCounterService from "@services/sales/invoice-counter.service";
import Decimal from "decimal.js";

import salesCalculation from "@services/sales/sales-calculation";
import currencyService from "@services/currency/currency.service";
import AppError from "@shared-errors/app.error";
import { isSafeMoneyAmount } from "@shared-helpers/money.helper";

interface SaleDiscountInput {
  type: SalesDiscountType;
  value: string | number;
}

interface SaleItemInput {
  productId: string;
  variantId?: string | null;
  quantity: number;
  discount?: SaleDiscountInput | null;
}

interface CreateDraftInput {
  customerId?: string | null;
  items: SaleItemInput[];
  currency: SalesCurrency;
  discount?: SaleDiscountInput | null;
  notes?: string | null;
}

interface UpdateDraftInput extends Partial<CreateDraftInput> {}
interface CompleteSaleInput {
  method: "cash";
  note?: string | null;
}

interface SalesFilters {
  status?: "draft" | "completed" | "cancelled";
  search?: string;
  page?: number;
  limit?: number;
}

class SalesService {
  private normalizeString(value?: string | null): string | null {
    return value?.trim() || null;
  }

  private normalizeDiscount(
    discount?: SaleDiscountInput | null,
  ): SaleDiscountInput | null {
    if (!discount) {
      return null;
    }

    return {
      type: discount.type,
      value: String(discount.value),
    };
  }

  private async buildCustomerSnapshot(
    businessId: string,
    customerId?: string | null,
  ) {
    if (!customerId) {
      return null;
    }

    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      throw new AppError("Invalid customer ID.", 400);
    }

    const customer: any = await Customer.findOne({
      _id: customerId,
      businessId,
      isActive: true,
    }).lean();

    if (!customer) {
      throw new AppError("Customer not found or inactive.", 404);
    }

    return {
      customerId: customer._id,
      customerCode: customer.customerCode,
      customerType: customer.customerType,
      name: customer.name,
      companyName: customer.companyName,
      contactPerson: customer.contactPerson,
      phone: customer.phone,
      email: customer.email,
      address: customer.address,
    };
  }

  private async buildSaleItems(
    businessId: string,
    inputs: SaleItemInput[],
    currency: SalesCurrency,
  ) {
    if (!Array.isArray(inputs) || inputs.length === 0) {
      throw new AppError("At least one sale item is required.", 400);
    }

    const saleItems = [];
    const calculationItems = [];

    for (const input of inputs) {
      if (!mongoose.Types.ObjectId.isValid(input.productId)) {
        throw new AppError("Invalid product ID.", 400);
      }

      if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
        throw new AppError("Sale quantity must be a positive integer.", 400);
      }

      const product: any = await Product.findOne({
        _id: input.productId,
        businessId,
        status: "active",
      }).lean();

      if (!product) {
        throw new AppError("Product not found or inactive.", 404);
      }

      let unitPrice: string;
      let productName: string;
      let variantName: string | null = null;
      let sku: string | null = null;
      let sourceCurrency: SalesCurrency;

      if (product.type === "standard") {
        if (input.variantId) {
          throw new AppError("Standard products cannot have a variant.", 400);
        }

        if (product.sellingPrice === null) {
          throw new AppError("Product selling price is not configured.", 400);
        }

        unitPrice = String(product.sellingPrice);
        productName = product.name;
        sku = product.sku;
        sourceCurrency = product.currency;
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

        unitPrice = String(variant.sellingPrice);
        productName = product.name;
        sku = variant.sku;
        sourceCurrency = variant.currency;

        variantName = variant.attributes
          .map(
            (attribute: { name: string; value: string }) =>
              `${attribute.name}: ${attribute.value}`,
          )
          .join(", ");
      }

      if (sourceCurrency !== currency) {
        const converted = await currencyService.convertAmount(businessId, {
          amount: unitPrice,
          from: sourceCurrency,
          to: currency,
        });

        unitPrice = converted.convertedAmount;
      }

      const normalizedDiscount = this.normalizeDiscount(input.discount);

      saleItems.push({
        productId: product._id,
        variantId: input.variantId
          ? new mongoose.Types.ObjectId(input.variantId)
          : null,
        productName,
        variantName,
        sku,
        quantity: input.quantity,
        unitPrice,
        lineSubtotal: "0",
        discount: normalizedDiscount
          ? {
              type: normalizedDiscount.type,
              value: String(normalizedDiscount.value),
              amount: "0",
            }
          : null,
        lineTotal: "0",
      });

      calculationItems.push({
        quantity: input.quantity,
        unitPrice,
        discount: normalizedDiscount ?? undefined,
      });
    }

    return {
      saleItems,
      calculationItems,
    };
  }

  private async buildDraftData(businessId: string, input: CreateDraftInput) {
    if (!["USD", "KHR"].includes(input.currency)) {
      throw new AppError("Unsupported sales currency.", 400);
    }

    const customer = await this.buildCustomerSnapshot(
      businessId,
      input.customerId,
    );

    const { saleItems, calculationItems } = await this.buildSaleItems(
      businessId,
      input.items,
      input.currency,
    );

    const normalizedDiscount = this.normalizeDiscount(input.discount);

    let calculation;

    try {
      calculation = salesCalculation.calculate({
        items: calculationItems,
        currency: input.currency,
        discount: normalizedDiscount ?? undefined,
      });
    } catch (error) {
      throw new AppError(
        error instanceof Error ? error.message : "Sales calculation failed.",
        400,
      );
    }

    const items = saleItems.map((item, index) => ({
      ...item,
      lineSubtotal: calculation.items[index].lineSubtotal,
      lineTotal: calculation.items[index].lineTotal,
      discount: item.discount
        ? {
            ...item.discount,
            amount: calculation.items[index].lineDiscountAmount,
          }
        : null,
    }));

    const discountSnapshot: SaleDiscountSnapshot | null = normalizedDiscount
      ? {
          type: normalizedDiscount.type,
          value: String(normalizedDiscount.value),
          amount: calculation.discountAmount,
        }
      : null;

    return {
      customer,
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
    input: CreateDraftInput,
  ) {
    const data = await this.buildDraftData(businessId, input);

    const sale = await Sale.create({
      ...data,
      businessId,
      invoiceNumber: null,
      status: "draft",
      createdBy: userId,
    });

    return sale;
  }

  async getAll(businessId: string, filters: SalesFilters = {}) {
    const page = Math.max(1, filters.page ?? 1);
    const limit = Math.min(100, Math.max(1, filters.limit ?? 20));

    const query: Record<string, unknown> = {
      businessId,
    };

    if (filters.status) {
      query.status = filters.status;
    }

    const search = filters.search?.trim();

    if (search) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const searchRegex = new RegExp(escapedSearch, "i");

      query.$or = [
        { invoiceNumber: searchRegex },
        { "customer.customerCode": searchRegex },
        { "customer.name": searchRegex },
        { "customer.companyName": searchRegex },
        { "customer.contactPerson": searchRegex },
        { "customer.phone": searchRegex },
        { "customer.email": searchRegex },
        { "items.productName": searchRegex },
        { "items.sku": searchRegex },
      ];
    }

    const [items, total] = await Promise.all([
      Sale.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Sale.countDocuments(query),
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

  async getById(businessId: string, saleId: string) {
    if (!mongoose.Types.ObjectId.isValid(saleId)) {
      throw new AppError("Invalid sale ID.", 400);
    }

    const sale = await Sale.findOne({
      _id: saleId,
      businessId,
    });

    if (!sale) {
      throw new AppError("Sale not found.", 404);
    }

    return sale;
  }

  async updateDraft(
    businessId: string,
    saleId: string,
    input: UpdateDraftInput,
  ) {
    const sale = await this.getById(businessId, saleId);

    if (sale.status !== "draft") {
      throw new AppError("Only draft sales can be updated.", 400);
    }

    if (sale.paymentReservation?.lockToken) {
      throw new AppError(
        "Sale cannot be updated while a payment is in progress.",
        409,
      );
    }

    const mergedInput: CreateDraftInput = {
      customerId:
        input.customerId !== undefined
          ? input.customerId
          : (sale.customer?.customerId?.toString() ?? null),
      items:
        input.items ??
        sale.items.map((item: any) => ({
          productId: item.productId.toString(),
          variantId: item.variantId?.toString() ?? null,
          quantity: item.quantity,
          discount: item.discount
            ? {
                type: item.discount.type,
                value: item.discount.value,
              }
            : null,
        })),
      currency: input.currency ?? sale.currency,
      discount:
        input.discount !== undefined
          ? input.discount
          : sale.discount
            ? {
                type: sale.discount.type,
                value: sale.discount.value,
              }
            : null,
      notes: input.notes !== undefined ? input.notes : sale.notes,
    };

    const data = await this.buildDraftData(businessId, mergedInput);

    const updatedSale = await Sale.findOneAndUpdate(
      {
        _id: sale._id,
        businessId,
        status: "draft",
        "paymentReservation.lockToken": null,
      },
      { $set: data },
      { new: true, runValidators: true },
    );

    if (!updatedSale) {
      throw new AppError(
        "Sale cannot be updated because a payment is in progress or the sale changed.",
        409,
      );
    }

    return updatedSale;
  }

  async deleteDraft(businessId: string, saleId: string) {
    const sale = await this.getById(businessId, saleId);

    if (sale.status !== "draft") {
      throw new AppError("Only draft sales can be deleted.", 400);
    }

    if (sale.paymentReservation?.lockToken) {
      throw new AppError(
        "Sale cannot be deleted while a payment is in progress.",
        409,
      );
    }

    const deletion = await Sale.deleteOne({
      _id: sale._id,
      businessId,
      status: "draft",
      "paymentReservation.lockToken": null,
    });

    if (deletion.deletedCount !== 1) {
      throw new AppError(
        "Sale cannot be deleted because a payment is in progress or the sale changed.",
        409,
      );
    }

    return {
      id: sale._id,
      deleted: true,
    };
  }

  async completeSale(
    businessId: string,
    userId: string,
    saleId: string,
    input: CompleteSaleInput,
  ) {
    const session = await mongoose.startSession();
    let completed: any;

    try {
      await session.withTransaction(async () => {
        const sale = await Sale.findOne({
          _id: saleId,
          businessId,
          status: "draft",
        }).session(session);

        if (!sale) {
          throw new AppError("Draft sale not found.", 404);
        }

        if (sale.paymentReservation?.lockToken) {
          throw new AppError(
            "Sale cannot be completed while a PayWay payment is in progress.",
            409,
          );
        }

        // A draft must not already contain payment records.
        if (sale.payments?.length) {
          throw new AppError(
            "This draft already contains payment records.",
            409,
          );
        }

        const paymentAmount = new Decimal(sale.grandTotal);

        if (!paymentAmount.isFinite() || paymentAmount.lte(0)) {
          throw new AppError("Invalid sale total amount.", 400);
        }

        sale.invoiceNumber = await invoiceCounterService.next(
          businessId,
          session,
        );

        // Deduct inventory and create stock movements.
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
                reason: `Sale ${sale.invoiceNumber || "completion"}`,
                performedBy: userId,
                saleId: sale._id,
              },
            ],
            { session },
          );
        }

        // Record the full cash payment.
        sale.payments.push({
          amount: paymentAmount.toFixed(),
          method: input.method,
          note: input.note?.trim() || null,
          paidAt: new Date(),
          paidBy: new mongoose.Types.ObjectId(userId),
          paymentTransactionId: null,
        } as any);

        // Complete the sale only after payment and inventory operations.
        sale.status = "completed" as any;
        sale.completedBy = new mongoose.Types.ObjectId(userId) as any;
        sale.completedAt = new Date();

        const completedSale = await Sale.findOneAndUpdate(
          {
            _id: sale._id,
            businessId,
            status: "draft",
            "paymentReservation.lockToken": null,
          },
          {
            $set: {
              invoiceNumber: sale.invoiceNumber,
              status: "completed",
              completedBy: sale.completedBy,
              completedAt: sale.completedAt,
            },
            $push: {
              payments: sale.payments[sale.payments.length - 1],
            },
          },
          {
            new: true,
            runValidators: true,
            session,
          },
        );

        if (!completedSale) {
          throw new AppError(
            "Sale cannot be completed because a payment reservation was acquired or the sale changed.",
            409,
          );
        }

        completed = completedSale;
      });

      return completed;
    } finally {
      await session.endSession();
    }
  }

  async addPayment(
    businessId: string,
    userId: string,
    saleId: string,
    input: {
      amount: string | number;
      method: "cash" | "bank_transfer" | "other";
      note?: string;
    },
  ) {
    const amount = new Decimal(input.amount);
    if (!amount.isFinite() || amount.lte(0))
      throw new AppError("Payment amount must be greater than zero.", 400);
    if (!isSafeMoneyAmount(amount))
      throw new AppError("Payment amount is outside the supported range.", 400);
    const session = await mongoose.startSession();
    let result: any;
    try {
      await session.withTransaction(async () => {
        const sale = await Sale.findOne({
          _id: saleId,
          businessId,
          status: "completed",
        }).session(session);
        if (!sale) throw new AppError("Completed sale not found.", 404);
        const paid = sale.payments.reduce(
          (sum: Decimal, p: any) => sum.plus(p.amount),
          new Decimal(0),
        );
        const due = new Decimal(sale.grandTotal).minus(paid);
        if (amount.gt(due))
          throw new AppError("Payment cannot exceed outstanding balance.", 400);
        sale.payments.push({
          amount: amount.toFixed(),
          method: input.method,
          note: input.note?.trim() || null,
          paidAt: new Date(),
          paidBy: new mongoose.Types.ObjectId(userId),
          paymentTransactionId: null,
        } as any);
        await sale.save({ session });
        result = sale;
      });
      return result;
    } finally {
      await session.endSession();
    }
  }

  async cancelSale(
    businessId: string,
    userId: string,
    saleId: string,
    reason: string,
  ) {
    if (!reason?.trim())
      throw new AppError("Cancellation reason is required.", 400);
    const session = await mongoose.startSession();
    let result: any;
    try {
      await session.withTransaction(async () => {
        const sale = await Sale.findOne({
          _id: saleId,
          businessId,
          status: "completed",
        }).session(session);
        if (!sale) throw new AppError("Completed sale not found.", 404);
        const paid = sale.payments.reduce(
          (sum: Decimal, p: any) => sum.plus(p.amount),
          new Decimal(0),
        );
        const refunded = new Decimal(sale.refundedAmount || "0");
        if (paid.gt(refunded))
          throw new AppError(
            "Refund payments before cancelling this sale.",
            409,
          );
        for (const item of sale.items) {
          const balanceFilter: any = { businessId, productId: item.productId };
          if (item.variantId) balanceFilter.variantId = item.variantId;
          else balanceFilter.variantId = { $exists: false };
          const balance = await InventoryBalance.findOneAndUpdate(
            balanceFilter,
            { $inc: { quantityOnHand: item.quantity } },
            { new: true, session, upsert: true, setDefaultsOnInsert: true },
          );
          const after = balance.quantityOnHand;
          await StockMovement.create(
            [
              {
                businessId,
                productId: item.productId,
                ...(item.variantId ? { variantId: item.variantId } : {}),
                type: "sale_restore",
                quantity: item.quantity,
                quantityBefore: after - item.quantity,
                quantityAfter: after,
                reason: `Cancelled sale ${sale.invoiceNumber}: ${reason.trim()}`,
                performedBy: userId,
                saleId: sale._id,
              },
            ],
            { session },
          );
        }
        sale.status = "cancelled" as any;
        sale.cancelledBy = new mongoose.Types.ObjectId(userId) as any;
        sale.cancelledAt = new Date();
        sale.cancellationReason = reason.trim();
        await sale.save({ session });
        result = sale;
      });
      return result;
    } finally {
      await session.endSession();
    }
  }

  async addRefund(
    businessId: string,
    userId: string,
    saleId: string,
    input: { amount: string | number; reason: string },
  ) {
    const amount = new Decimal(input.amount);
    if (!amount.isFinite() || amount.lte(0))
      throw new AppError("Refund amount must be greater than zero.", 400);
    if (!isSafeMoneyAmount(amount))
      throw new AppError("Refund amount is outside the supported range.", 400);
    if (!input.reason?.trim())
      throw new AppError("Refund reason is required.", 400);
    const session = await mongoose.startSession();
    let result: any;
    try {
      await session.withTransaction(async () => {
        const sale = await Sale.findOne({
          _id: saleId,
          businessId,
          status: { $in: ["completed", "cancelled"] },
        }).session(session);
        if (!sale) throw new AppError("Sale not found.", 404);

        if (sale.payments.some((payment: any) => payment.method === "payway")) {
          throw new AppError(
            "PayWay refunds must be completed in the PayWay merchant portal before they are recorded here.",
            409,
          );
        }

        const paid = sale.payments.reduce(
          (sum: Decimal, p: any) => sum.plus(p.amount),
          new Decimal(0),
        );
        const refunded = new Decimal(sale.refundedAmount || "0");
        if (amount.gt(paid.minus(refunded)))
          throw new AppError("Refund exceeds refundable amount.", 400);
        sale.refunds.push({
          amount: amount.toFixed(),
          reason: input.reason.trim(),
          refundedAt: new Date(),
          refundedBy: new mongoose.Types.ObjectId(userId),
        } as any);
        sale.refundedAmount = refunded.plus(amount).toFixed();
        await sale.save({ session });
        result = sale;
      });
      return result;
    } finally {
      await session.endSession();
    }
  }
}

export default new SalesService();
