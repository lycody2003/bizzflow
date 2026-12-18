import mongoose from "mongoose";
import Business from "../../../src/models/business.model";
import User from "../../../src/models/user.model";
import Category from "../../../src/models/category.model";
import Unit from "../../../src/models/unit.model";
import Product from "../../../src/models/product.model";
import InventoryBalance from "../../../src/models/inventory-balance.model";
import Sale from "../../../src/models/sale.model";
import StockMovement from "../../../src/models/stock-movement.model";
import InvoiceCounter from "../../../src/models/invoice-counter.model";
import BusinessSubscription from "../../../src/models/business-subscription.model";
import SubscriptionPlan from "../../../src/models/subscription-plan.model";
import { SUBSCRIPTION_MODULE_KEYS } from "../../../src/shared/constants/subscription-modules";
import tokenService from "../../../src/services/auth/token.service";

export async function createSalesFixtures(options: {
  subscription?: boolean;
} = {}) {
  const businessId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const categoryId = new mongoose.Types.ObjectId();
  const unitId = new mongoose.Types.ObjectId();
  const productId = new mongoose.Types.ObjectId();

  const email = `sales-test-${userId.toString()}@example.com`;

  const user = await User.create({
    _id: userId,
    firstName: "Integration",
    lastName: "Tester",
    email,
    passwordHash: "integration-test-placeholder",
    businessId,
    status: "active",
  });

  const business = await Business.create({
    _id: businessId,
    name: `Sales Test ${businessId.toString()}`,
    ownerId: userId,
    status: "active",
  });

  await InvoiceCounter.create({
    businessId,
    sequence: 0,
  });

  await Category.create({
    _id: categoryId,
    name: `Test Category ${businessId.toString()}`,
    businessId,
    isActive: true,
  });

  await Unit.create({
    _id: unitId,
    name: `Test Unit ${businessId.toString()}`,
    symbol: `T${businessId.toString().slice(-6)}`,
    businessId,
    isActive: true,
  });

  const product = await Product.create({
    _id: productId,
    name: "Integration Test Product",
    sku: `TEST-${businessId.toString()}`,
    category: categoryId,
    type: "standard",
    unit: unitId,
    costPrice: 5,
    sellingPrice: 10,
    currency: "USD",
    stockQuantity: 10,
    minimumStock: 0,
    status: "active",
    businessId,
  });

  await InventoryBalance.create({
    businessId,
    productId,
    quantityOnHand: 10,
  });

  if (options.subscription !== false) {
    const plan = await SubscriptionPlan.create({
      name: `Test Unlimited ${businessId.toString()}`,
      nameKey: `test unlimited ${businessId.toString()}`,
      description: "Integration test plan with full workspace access.",
      price: 0,
      currency: "USD",
      billingCycle: "monthly",
      modules: [...SUBSCRIPTION_MODULE_KEYS],
      staffLimit: null,
      isActive: true,
    });

    await BusinessSubscription.create({
      businessId: businessId,
      planId: plan._id,
      status: "active",
      startsAt: new Date(),
      endsAt: null,
      notes: null,
      assignedBy: null,
      source: "superadmin",
    });
  }

  const accessToken = tokenService.generateAccessToken({
    userId: user._id.toString(),
    email: user.email,
  });

  return {
    business,
    businessId: businessId.toString(),
    user,
    userId: userId.toString(),
    product,
    productId: productId.toString(),
    accessToken,
  };
}

export async function cleanupSalesFixtures(businessId: string, userId: string) {
  if (mongoose.connection.readyState !== 1) {
    throw new Error("Cleanup aborted: MongoDB is not connected.");
  }

  if (mongoose.connection.name !== "bizzflow_test") {
    throw new Error(
      `Cleanup aborted: unexpected database "${mongoose.connection.name}".`,
    );
  }

  if (
    !mongoose.Types.ObjectId.isValid(businessId) ||
    !mongoose.Types.ObjectId.isValid(userId)
  ) {
    throw new Error("Cleanup aborted: invalid fixture ObjectId.");
  }

  const businessObjectId = new mongoose.Types.ObjectId(businessId);
  const userObjectId = new mongoose.Types.ObjectId(userId);

  await Promise.all([
    Sale.deleteMany({ businessId: businessObjectId }),
    StockMovement.deleteMany({ businessId: businessObjectId }),
    InvoiceCounter.deleteMany({ businessId: businessObjectId }),
    InventoryBalance.deleteMany({ businessId: businessObjectId }),
    Product.deleteMany({ businessId: businessObjectId }),
    Category.deleteMany({ businessId: businessObjectId }),
    Unit.deleteMany({ businessId: businessObjectId }),
    Business.deleteMany({ ownerId: userObjectId }),
    User.deleteMany({ _id: userObjectId }),
    BusinessSubscription.deleteMany({ businessId: businessObjectId }),
    SubscriptionPlan.deleteMany({
      nameKey: `test unlimited ${businessId}`,
    }),
  ]);
}
