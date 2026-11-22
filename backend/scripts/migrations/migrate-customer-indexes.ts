import mongoose from "mongoose";
import database from "../../src/configs/database";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const execute = args.includes("--execute");
const testDatabase = args.includes("--test");

const validArgs = new Set(["--dry-run", "--execute", "--test"]);

if (
  dryRun === execute ||
  args.some((arg) => !validArgs.has(arg)) ||
  args.length !== new Set(args).size
) {
  console.error(
    "Usage: npx tsx scripts/migrations/migrate-customer-indexes.ts -- [--test] --dry-run | --execute",
  );
  process.exit(1);
}

interface IndexDefinition {
  name: string;
  key: Record<string, 1 | -1>;
  unique?: boolean;
}

const customerIndexes: IndexDefinition[] = [
  {
    name: "business_customer_code_unique",
    key: { businessId: 1, customerCode: 1 },
    unique: true,
  },
  {
    name: "business_customer_type_status",
    key: { businessId: 1, customerType: 1, isActive: 1 },
  },
];

function sameObject(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

async function collectionExists(
  db: mongoose.mongo.Db,
  name: string,
): Promise<boolean> {
  return db.listCollections({ name }, { nameOnly: true }).hasNext();
}

async function main(): Promise<void> {
  await database.connect({ test: testDatabase });

  const db = database.getDatabase().db;

  if (!db) {
    throw new Error("MongoDB database is unavailable.");
  }

  console.log("\n=== Customer Index Migration ===");
  console.log(`Mode: ${dryRun ? "DRY RUN" : "EXECUTE"}`);
  console.log(`Database: ${db.databaseName}`);

  const exists = await collectionExists(db, "customers");

  console.log(`Customers collection exists: ${exists}`);

  if (!exists && dryRun) {
    console.log("Would create customers collection.");
    console.log("Would create: customers.business_customer_code_unique");
    console.log("Would create: customers.business_customer_type_status");
    console.log("\\nDry run only. No database changes were made.");
    return;
  }

  if (!exists) {
    await db.createCollection("customers");
    console.log("Created customers collection.");
  }

  const collection = db.collection("customers");
  const existingIndexes = await collection.listIndexes().toArray();

  const duplicates = await collection
    .aggregate([
      {
        $group: {
          _id: {
            businessId: "$businessId",
            customerCode: "$customerCode",
          },
          count: { $sum: 1 },
          ids: { $push: "$_id" },
        },
      },
      { $match: { count: { $gt: 1 } } },
    ])
    .toArray();

  if (duplicates.length > 0) {
    console.error("\nMigration blocked. Duplicate customer codes found:");

    for (const duplicate of duplicates) {
      console.error(JSON.stringify(duplicate));
    }

    throw new Error("Duplicate customer codes detected. No indexes were created.");
  }

  console.log("No duplicate customer codes found.");

  const plannedIndexes: IndexDefinition[] = [];

  for (const definition of customerIndexes) {
    const existing = existingIndexes.find(
      (index) => index.name === definition.name,
    );

    if (existing) {
      const matches =
        sameObject(existing.key, definition.key) &&
        Boolean(existing.unique) === Boolean(definition.unique);

      if (!matches) {
        throw new Error(
          `Index "${definition.name}" exists with different options. Manual review required.`,
        );
      }

      console.log(`Already exists: customers.${definition.name}`);
      continue;
    }

    const equivalent = existingIndexes.find(
      (index) =>
        sameObject(index.key, definition.key) &&
        Boolean(index.unique) === Boolean(definition.unique),
    );

    if (equivalent) {
      console.log(
        `Equivalent index already exists: customers.${equivalent.name}`,
      );
      continue;
    }

    plannedIndexes.push(definition);
  }

  if (dryRun) {
    console.log("\n=== Planned Customer Indexes ===");

    for (const definition of plannedIndexes) {
      console.log(`Would create: customers.${definition.name}`);
    }

    console.log("\nDry run only. No database changes were made.");
    return;
  }

  for (const definition of plannedIndexes) {
    await collection.createIndex(definition.key, {
      name: definition.name,
      ...(definition.unique ? { unique: true } : {}),
    });

    console.log(`Created: customers.${definition.name}`);
  }

  console.log("\nCustomer indexes are ready.");
}

main()
  .catch((error: unknown) => {
    console.error("\nMigration failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await database.disconnect();
  });
