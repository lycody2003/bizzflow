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
    "Usage: npx tsx scripts/migrations/migrate-currency-indexes.ts -- [--test] --dry-run | --execute",
  );
  process.exit(1);
}

interface IndexDefinition {
  name: string;
  key: Record<string, 1 | -1>;
  unique?: boolean;
}

const currencySettingsIndexes: IndexDefinition[] = [
  {
    name: "business_currency_settings_unique",
    key: { businessId: 1 },
    unique: true,
  },
];

const exchangeRateIndexes: IndexDefinition[] = [
  {
    name: "business_exchange_rate_effective_unique",
    key: {
      businessId: 1,
      baseCurrency: 1,
      targetCurrency: 1,
      effectiveAt: 1,
    },
    unique: true,
  },
  {
    name: "business_exchange_rate_history",
    key: {
      businessId: 1,
      baseCurrency: 1,
      targetCurrency: 1,
      effectiveAt: -1,
    },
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

async function findDuplicates(
  db: mongoose.mongo.Db,
  collectionName: string,
  groupFields: string[],
): Promise<string[]> {
  const groupId = Object.fromEntries(
    groupFields.map((field) => [field, `$${field}`]),
  );

  const duplicates = await db
    .collection(collectionName)
    .aggregate([
      {
        $group: {
          _id: groupId,
          count: { $sum: 1 },
          ids: { $push: "$_id" },
        },
      },
      { $match: { count: { $gt: 1 } } },
    ])
    .toArray();

  return duplicates.map((item) => JSON.stringify(item));
}

async function ensureIndexes(
  db: mongoose.mongo.Db,
  collectionName: string,
  definitions: IndexDefinition[],
): Promise<void> {
  const collection = db.collection(collectionName);
  const existingIndexes = await collection.listIndexes().toArray();

  for (const definition of definitions) {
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

      console.log(`Already exists: ${collectionName}.${definition.name}`);
      continue;
    }

    const equivalent = existingIndexes.find(
      (index) =>
        sameObject(index.key, definition.key) &&
        Boolean(index.unique) === Boolean(definition.unique),
    );

    if (equivalent) {
      console.log(
        `Equivalent index already exists: ${collectionName}.${equivalent.name}`,
      );
      continue;
    }

    if (dryRun) {
      console.log(`Would create: ${collectionName}.${definition.name}`);
      continue;
    }

    await collection.createIndex(definition.key, {
      name: definition.name,
      ...(definition.unique ? { unique: true } : {}),
    });

    console.log(`Created: ${collectionName}.${definition.name}`);
  }
}

async function main(): Promise<void> {
  await database.connect({ test: testDatabase });

  const db = database.getDatabase().db;

  if (!db) {
    throw new Error("MongoDB database is unavailable.");
  }

  console.log("\n=== Currency Index Migration ===");
  console.log(`Mode: ${dryRun ? "DRY RUN" : "EXECUTE"}`);
  console.log(`Database: ${db.databaseName}`);

  const settingsExists = await collectionExists(db, "currencysettings");
  const ratesExists = await collectionExists(db, "exchangerates");

  console.log(`CurrencySettings collection exists: ${settingsExists}`);
  console.log(`ExchangeRates collection exists: ${ratesExists}`);

  const problems: string[] = [];

  if (settingsExists) {
    problems.push(
      ...(
        await findDuplicates(db, "currencysettings", ["businessId"])
      ).map((item) => `Duplicate currency settings: ${item}`),
    );
  }

  if (ratesExists) {
    problems.push(
      ...(
        await findDuplicates(db, "exchangerates", [
          "businessId",
          "baseCurrency",
          "targetCurrency",
          "effectiveAt",
        ])
      ).map((item) => `Duplicate exchange rate: ${item}`),
    );
  }

  if (problems.length > 0) {
    console.error("\nMigration blocked. Resolve these conflicts first:");

    for (const problem of problems) {
      console.error(`- ${problem}`);
    }

    throw new Error("Duplicate records detected. No indexes were created.");
  }

  console.log("\nNo duplicate records found.");

  if (dryRun) {
    console.log("\n=== Planned Currency Indexes ===");

    if (settingsExists) {
      await ensureIndexes(
        db,
        "currencysettings",
        currencySettingsIndexes,
      );
    } else {
      console.log("Would create collection: currencysettings");

      for (const index of currencySettingsIndexes) {
        console.log(`Would create: currencysettings.${index.name}`);
      }
    }

    if (ratesExists) {
      await ensureIndexes(db, "exchangerates", exchangeRateIndexes);
    } else {
      console.log("Would create collection: exchangerates");

      for (const index of exchangeRateIndexes) {
        console.log(`Would create: exchangerates.${index.name}`);
      }
    }

    console.log("\nDry run only. No database changes were made.");
    return;
  }

  if (!settingsExists) {
    await db.createCollection("currencysettings");
    console.log("Created currencysettings collection.");
  }

  if (!ratesExists) {
    await db.createCollection("exchangerates");
    console.log("Created exchangerates collection.");
  }

  await ensureIndexes(
    db,
    "currencysettings",
    currencySettingsIndexes,
  );

  await ensureIndexes(db, "exchangerates", exchangeRateIndexes);

  console.log("\nCurrency indexes are ready.");
}

main()
  .catch((error: unknown) => {
    console.error("\nMigration failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await database.disconnect();
  });
