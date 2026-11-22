import mongoose from "mongoose";

import Customer, {
  type CustomerType,
} from "@models/customer.model";
import CustomerCodeCounter from "@models/customer-code-counter.model";
import AppError from "@shared-errors/app.error";

interface CreateCustomerInput {
  customerType: CustomerType;
  name?: string | null;
  companyName?: string | null;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  notes?: string | null;
}

interface UpdateCustomerInput {
  name?: string | null;
  companyName?: string | null;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  notes?: string | null;
}

interface CustomerFilters {
  search?: string;
  customerType?: CustomerType;
  status?: "all" | "active" | "inactive";
  page?: number;
  limit?: number;
  sortBy?: "createdAt" | "customerCode" | "name" | "companyName";
  sortOrder?: "asc" | "desc";
}

class CustomerService {
  private normalizeOptionalString(
    value: string | null | undefined,
  ): string | null {
    return value?.trim() || null;
  }

  private formatCustomerCode(sequence: number): string {
    return `CUS-${String(sequence).padStart(6, "0")}`;
  }

  private validateCustomerInput(
    input: CreateCustomerInput | UpdateCustomerInput,
    customerType: CustomerType,
  ): void {
    if (customerType === "individual") {
      if (!input.name?.trim()) {
        throw new AppError("Customer name is required.", 400);
      }
    } else if (!input.companyName?.trim()) {
      throw new AppError("Company name is required.", 400);
    }
  }

  private handleDatabaseError(error: unknown): never {
    if (
      error instanceof mongoose.mongo.MongoServerError &&
      error.code === 11000
    ) {
      throw new AppError(
        "Customer code conflict. Please try again.",
        409,
      );
    }

    throw error;
  }

  async create(businessId: string, input: CreateCustomerInput) {
    this.validateCustomerInput(input, input.customerType);

    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const session = await mongoose.startSession();

      let result: InstanceType<typeof Customer> | null = null;

      try {
        await session.withTransaction(async () => {
          const counter = await CustomerCodeCounter.findOneAndUpdate(
            { businessId },
            { $inc: { sequence: 1 } },
            {
              new: true,
              session,
              runValidators: true,
            },
          );

          if (!counter) {
            throw new AppError(
              "Customer code counter is not initialized for this business.",
              500,
            );
          }

          const customerCode = this.formatCustomerCode(counter.sequence);

          const [customer] = await Customer.create(
            [
              {
                businessId,
                customerCode,
                customerType: input.customerType,
                name:
                  input.customerType === "individual"
                    ? this.normalizeOptionalString(input.name)
                    : null,
                companyName:
                  input.customerType === "business"
                    ? this.normalizeOptionalString(input.companyName)
                    : null,
                contactPerson: this.normalizeOptionalString(
                  input.contactPerson,
                ),
                phone: this.normalizeOptionalString(input.phone),
                email:
                  this.normalizeOptionalString(input.email)?.toLowerCase() ??
                  null,
                address: this.normalizeOptionalString(input.address),
                notes: this.normalizeOptionalString(input.notes),
              },
            ],
            { session },
          );

          result = customer;
        });

        if (!result) {
          throw new AppError("Customer creation failed.", 500);
        }

        return result;
      } catch (error) {
        if (
          error instanceof mongoose.mongo.MongoServerError &&
          error.code === 11000 &&
          attempt < maxAttempts
        ) {
          continue;
        }

        return this.handleDatabaseError(error);
      } finally {
        await session.endSession();
      }
    }

    throw new AppError(
      "Customer creation failed after multiple attempts.",
      500,
    );
  }

  async getAll(
    businessId: string,
    filters: CustomerFilters = {},
  ) {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;

    const query: Record<string, unknown> = { businessId };

    if (filters.customerType) {
      query.customerType = filters.customerType;
    }

    if (filters.status === "active") {
      query.isActive = true;
    } else if (filters.status === "inactive") {
      query.isActive = false;
    }

    if (filters.search?.trim()) {
      const search = filters.search.trim().replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&",
      );

      const regex = new RegExp(search, "i");

      query.$or = [
        { customerCode: regex },
        { name: regex },
        { companyName: regex },
        { contactPerson: regex },
        { phone: regex },
        { email: regex },
      ];
    }

    const sortBy = filters.sortBy ?? "createdAt";
    const sortOrder = filters.sortOrder === "asc" ? 1 : -1;

    const [items, total] = await Promise.all([
      Customer.find(query)
        .sort({ [sortBy]: sortOrder, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Customer.countDocuments(query),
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

  async getById(businessId: string, customerId: string) {
    const customer = await Customer.findOne({
      _id: customerId,
      businessId,
    });

    if (!customer) {
      throw new AppError("Customer not found.", 404);
    }

    return customer;
  }

  async update(
    businessId: string,
    customerId: string,
    input: UpdateCustomerInput,
  ) {
    const customer = await Customer.findOne({
      _id: customerId,
      businessId,
    });

    if (!customer) {
      throw new AppError("Customer not found.", 404);
    }

    const updateData: UpdateCustomerInput = { ...input };

    if (customer.customerType === "individual") {
      if (input.name !== undefined) {
        this.validateCustomerInput(
          { name: input.name },
          "individual",
        );
      }

      if (input.companyName !== undefined) {
        updateData.companyName = null;
      }
    } else {
      if (input.companyName !== undefined) {
        this.validateCustomerInput(
          { companyName: input.companyName },
          "business",
        );
      }

      if (input.name !== undefined) {
        updateData.name = null;
      }
    }

    for (const field of [
      "name",
      "companyName",
      "contactPerson",
      "phone",
      "email",
      "address",
      "notes",
    ] as const) {
      if (updateData[field] !== undefined) {
        const normalized = this.normalizeOptionalString(
          updateData[field],
        );

        Object.assign(updateData, {
          [field]:
            field === "email" ? normalized?.toLowerCase() ?? null : normalized,
        });
      }
    }

    try {
      const updatedCustomer = await Customer.findOneAndUpdate(
        {
          _id: customerId,
          businessId,
        },
        { $set: updateData },
        {
          new: true,
          runValidators: true,
        },
      );

      if (!updatedCustomer) {
        throw new AppError("Customer not found.", 404);
      }

      return updatedCustomer;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      return this.handleDatabaseError(error);
    }
  }

  async deactivate(businessId: string, customerId: string) {
    const customer = await Customer.findOneAndUpdate(
      {
        _id: customerId,
        businessId,
        isActive: true,
      },
      {
        $set: { isActive: false },
      },
      {
        new: true,
      },
    );

    if (!customer) {
      throw new AppError("Customer not found.", 404);
    }

    return customer;
  }

  async activate(businessId: string, customerId: string) {
    const customer = await Customer.findOneAndUpdate(
      {
        _id: customerId,
        businessId,
        isActive: false,
      },
      {
        $set: { isActive: true },
      },
      {
        new: true,
      },
    );

    if (!customer) {
      throw new AppError("Customer not found.", 404);
    }

    return customer;
  }
}

export default new CustomerService();
