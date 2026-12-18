export const SUBSCRIPTION_MODULE_CATALOG = [
  {
    key: "dashboard",
    label: "Dashboard",
    description: "Business overview and performance dashboards.",
    icon: "layout-dashboard",
  },
  {
    key: "products",
    label: "Products",
    description: "Product catalogue, variants and pricing.",
    icon: "package",
  },
  {
    key: "categories",
    label: "Categories",
    description: "Organize products into categories.",
    icon: "tags",
  },
  {
    key: "inventory",
    label: "Inventory",
    description: "Stock levels, movements and adjustments.",
    icon: "warehouse",
  },
  {
    key: "sales",
    label: "Sales / POS",
    description: "Point-of-sale checkout, invoices and customer payments.",
    icon: "shopping-cart",
  },
  {
    key: "purchases",
    label: "Purchases",
    description: "Supplier purchases, receiving and supplier payments.",
    icon: "shopping-bag",
  },
  {
    key: "customers",
    label: "Customers",
    description: "Customer profiles and contact information.",
    icon: "users",
  },
  {
    key: "reports",
    label: "Reports",
    description: "Sales, purchase, profit and inventory reports.",
    icon: "chart-no-axes-combined",
  },
] as const;

export const SUBSCRIPTION_MODULE_KEYS = SUBSCRIPTION_MODULE_CATALOG.map(
  (module) => module.key,
);

export function isSubscriptionModuleKey(value: string): boolean {
  return (SUBSCRIPTION_MODULE_KEYS as readonly string[]).includes(value);
}

export function getPermissionModule(permissionKey: string): string {
  return permissionKey.split(".")[0] ?? "";
}
