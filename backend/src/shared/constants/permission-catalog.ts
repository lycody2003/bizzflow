/**
 * BizzFlow Permission Catalog
 *
 * Permission keys are platform-defined and cannot be created by businesses.
 * Business owners can only assign permissions from this catalog to their roles.
 *
 * This catalog defines available permissions only. Staff authorization and
 * subscription-plan enforcement will be implemented in a later phase.
 */

export const PERMISSION_CATALOG = [
  {
    module: "dashboard",
    label: "Dashboard",
    permissions: [
      {
        key: "dashboard.view",
        label: "View Dashboard",
        description: "View business dashboard information.",
      },
    ],
  },
  {
    module: "products",
    label: "Products",
    permissions: [
      {
        key: "products.view",
        label: "View Products",
        description: "View the business product list and details.",
      },
      {
        key: "products.create",
        label: "Create Products",
        description: "Create new products.",
      },
      {
        key: "products.update",
        label: "Update Products",
        description: "Edit existing products.",
      },
      {
        key: "products.deactivate",
        label: "Deactivate Products",
        description: "Deactivate products.",
      },
    ],
  },
  {
    module: "categories",
    label: "Categories",
    permissions: [
      {
        key: "categories.view",
        label: "View Categories",
        description: "View product categories.",
      },
      {
        key: "categories.create",
        label: "Create Categories",
        description: "Create product categories.",
      },
      {
        key: "categories.update",
        label: "Update Categories",
        description: "Edit product categories.",
      },
      {
        key: "categories.deactivate",
        label: "Deactivate Categories",
        description: "Deactivate product categories.",
      },
    ],
  },
  {
    module: "inventory",
    label: "Inventory",
    permissions: [
      {
        key: "inventory.view",
        label: "View Inventory",
        description: "View inventory and stock information.",
      },
      {
        key: "inventory.adjust",
        label: "Adjust Inventory",
        description: "Adjust product stock quantities.",
      },
    ],
  },
  {
    module: "sales",
    label: "Sales",
    permissions: [
      {
        key: "sales.view",
        label: "View Sales",
        description: "View sales records and details.",
      },
      {
        key: "sales.create",
        label: "Create Sales",
        description: "Create sales transactions.",
      },
      {
        key: "sales.update",
        label: "Update Sales",
        description: "Update permitted sales information.",
      },
      {
        key: "sales.cancel",
        label: "Cancel Sales",
        description: "Cancel sales transactions.",
      },
    ],
  },
  {
    module: "reports",
    label: "Reports",
    permissions: [
      {
        key: "reports.view",
        label: "View Reports",
        description: "View sales, purchase, profit and inventory reports.",
      },
    ],
  },
  {
    module: "customers",
    label: "Customers",
    permissions: [
      {
        key: "customers.view",
        label: "View Customers",
        description: "View customer records.",
      },
      {
        key: "customers.create",
        label: "Create Customers",
        description: "Create customer records.",
      },
      {
        key: "customers.update",
        label: "Update Customers",
        description: "Edit customer records.",
      },
      {
        key: "customers.deactivate",
        label: "Deactivate Customers",
        description: "Deactivate customer records.",
      },
    ],
  },
  {
    module: "purchases",
    label: "Purchases",
    permissions: [
      {
        key: "purchases.view",
        label: "View Purchases",
        description: "View purchase records and details.",
      },
      {
        key: "purchases.create",
        label: "Create Purchases",
        description: "Create purchase orders and supplier bills.",
      },
      {
        key: "purchases.update",
        label: "Update Purchases",
        description: "Edit draft purchase records.",
      },
      {
        key: "purchases.receive",
        label: "Receive Purchases",
        description: "Receive stock and complete purchase orders.",
      },
      {
        key: "purchases.cancel",
        label: "Cancel Purchases",
        description: "Cancel completed purchases and reverse stock.",
      },
    ],
  },
  {
    module: "units",
    label: "Units",
    permissions: [
      {
        key: "units.view",
        label: "View Units",
        description: "View measurement units.",
      },
      {
        key: "units.create",
        label: "Create Units",
        description: "Create measurement units.",
      },
      {
        key: "units.update",
        label: "Update Units",
        description: "Edit measurement units.",
      },
      {
        key: "units.deactivate",
        label: "Deactivate Units",
        description: "Deactivate measurement units.",
      },
    ],
  },
  {
    module: "currency",
    label: "Currency",
    permissions: [
      {
        key: "currency.view",
        label: "View Currency Settings",
        description: "View business currency settings.",
      },
      {
        key: "currency.update",
        label: "Update Currency Settings",
        description: "Change business currency settings.",
      },
    ],
  },
] as const;

export const PERMISSION_KEYS = PERMISSION_CATALOG.flatMap(
  (module) => module.permissions.map((permission) => permission.key),
);

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export function isPermissionKey(value: string): value is PermissionKey {
  return PERMISSION_KEYS.some((permissionKey) => permissionKey === value);
}
