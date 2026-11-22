import type { Request, Response, NextFunction } from "express";

import customerService from "@services/customer/customer.service";
import responseHelper from "@shared-helpers/response.helper";

class CustomerController {
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const customer = await customerService.create(
        req.auth!.businessId,
        res.locals.validated.body,
      );

      responseHelper.success(res, "Customer created successfully.", customer, 201);
    } catch (error) {
      next(error);
    }
  }

  async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const customers = await customerService.getAll(
        req.auth!.businessId,
        res.locals.validated.query,
      );

      responseHelper.success(res, "Customers retrieved successfully.", customers);
    } catch (error) {
      next(error);
    }
  }

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const customer = await customerService.getById(
        req.auth!.businessId,
        res.locals.validated.params.id,
      );

      responseHelper.success(res, "Customer retrieved successfully.", customer);
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const customer = await customerService.update(
        req.auth!.businessId,
        res.locals.validated.params.id,
        res.locals.validated.body,
      );

      responseHelper.success(res, "Customer updated successfully.", customer);
    } catch (error) {
      next(error);
    }
  }

  async deactivate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const customer = await customerService.deactivate(
        req.auth!.businessId,
        res.locals.validated.params.id,
      );

      responseHelper.success(res, "Customer deactivated successfully.", customer);
    } catch (error) {
      next(error);
    }
  }

  async activate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const customer = await customerService.activate(
        req.auth!.businessId,
        res.locals.validated.params.id,
      );

      responseHelper.success(res, "Customer activated successfully.", customer);
    } catch (error) {
      next(error);
    }
  }
}

export default new CustomerController();
