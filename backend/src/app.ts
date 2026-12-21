import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";

import configEnv from "@configs/env";

import healthRoutes from "@routes/v1/health.routes";
import authRoutes from "@routes/v1/auth.routes";
import csrfRoutes from "@routes/v1/csrf.routes";
import businessRoutes from "@routes/v1/business.routes";
import userRoutes from "@routes/v1/user.routes";
import productRoutes from "@routes/v1/product.routes";
import inventoryRoutes from "@routes/v1/inventory.routes";
import categoryRoutes from "@routes/v1/category.routes";
import customerRoutes from "@routes/v1/customer.routes";
import unitRoutes from "@routes/v1/unit.routes";
import roleRoutes from "@routes/v1/role.routes";
import permissionRoutes from "@routes/v1/permission.routes";
import dashboardRoutes from "@routes/v1/dashboard.routes";
import currencyRoutes from "@routes/v1/currency.routes";
import salesRoutes from "@routes/v1/sales.routes";
import purchasesRoutes from "@routes/v1/purchases.routes";
import reportsRoutes from "@routes/v1/reports.routes";
import staffRoutes from "@routes/v1/staff.routes";
import superAdminRoutes from "@routes/v1/superadmin.routes";
import subscriptionRoutes from "@routes/v1/subscription.routes";
import registrationRoutes from "@routes/v1/registration.routes";

import notFoundMiddleware from "@middlewares/not-found.middleware";
import errorMiddleware from "@middlewares/error.middleware";

class App {
  public readonly app = express();

  constructor() {
    this.initializeMiddlewares();
    this.initializeRoutes();
    this.initializeNotFound();
    this.initializeErrorHandling();
  }

  private initializeMiddlewares(): void {
    this.app.use(helmet());

    // Authenticated API responses can contain customer PII and business
    // financial data. Prevent browser and intermediary caching.
    this.app.use(configEnv.API_BASE_PATH, (_req, res, next) => {
      res.setHeader("Cache-Control", "no-store, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      next();
    });

    this.app.use(
      cors({
        origin: configEnv.CORS_ORIGINS,
        credentials: true,
      }),
    );

    this.app.use(morgan("dev"));
    this.app.use(express.json({ limit: "1mb" }));
    this.app.use(express.urlencoded({ extended: true }));
    this.app.use(cookieParser());
  }

  private initializeRoutes(): void {
    this.app.use(`${configEnv.API_BASE_PATH}/health`, healthRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/csrf`, csrfRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/auth`, authRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/businesses`, businessRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/users`, userRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/products`, productRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/inventory`, inventoryRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/categories`, categoryRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/customers`, customerRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/units`, unitRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/roles`, roleRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/permissions`, permissionRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/dashboard`, dashboardRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/currency`, currencyRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/sales`, salesRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/purchases`, purchasesRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/reports`, reportsRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/staff`, staffRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/superadmin`, superAdminRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/subscription`, subscriptionRoutes);
    this.app.use(`${configEnv.API_BASE_PATH}/registration-requests`, registrationRoutes);
  }

  private initializeNotFound(): void {
    this.app.use(notFoundMiddleware.handle);
  }

  private initializeErrorHandling(): void {
    this.app.use(errorMiddleware.handle);
  }
}

export default new App().app;
