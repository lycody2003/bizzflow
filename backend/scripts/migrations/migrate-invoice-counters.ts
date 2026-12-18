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
    "Usage: npx tsx scripts/migrations/migrate-invoice-counters.ts -- [--test] --dry-run | --execute",
  );
  process.exit(1);
}

async function main(): Promise<void> {
  await database.connect({ test: testDatabase });

  const db = database.getDatabase().db;

  if (!db) {
    throw new Error("MongoDB database is unavailable.");
  }

  const businesses = db.collection("businesses");
  const counters = db.collection("invoicecounters");
  const sales = db.collection("sales");

  console.log("\n=== Invoice Counter Migration ===");
  console.log(`Mode: ${dryRun ? "DRY RUN" : "EXECUTE"}`);
  console.log(`Database: ${db.databaseName}`);

  const existingCounterIndexes = await counters
    .listIndexes()
    .toArray()
    .catch((error: unknown) => {
      if (
        error instanceof mongoose.mongo.MongoServerError &&
        error.code === 26
      ) {
        return [];
      }
      throw error;
    });

  const uniqueIndex = existingCounterIndexes.find(
    (index) => index.name === "business_invoice_counter_unique",
  );

  if (uniqueIndex) {
    const matches =
      JSON.stringify(uniqueIndex.key) === JSON.stringify({ businessId: 1 }) &&
      Boolean(uniqueIndex.unique);

    if (!matches) {
      throw new Error(
        'Index "business_invoice_counter_unique" exists with different options. Manual review required.',
      );
    }
  }

  const equivalentIndex = existingCounterIndexes.find(
    (index) =>
      JSON.stringify(index.key) === JSON.stringify({ businessId: 1 }) &&
      Boolean(index.unique),
  );

  const duplicateCounters = await counters
    .aggregate([
      {
        $group: {
          _id: "$businessId",
          count: { $sum: 1 },
        },
      },
      { $match: { count: { $gt: 1 } } },
    ])
    .toArray()
    .catch((error: unknown) => {
      if (
        error instanceof mongoose.mongo.MongoServerError &&
        error.code === 26
      ) {
        return [];
      }
      throw error;
    });

  if (duplicateCounters.length > 0) {
    throw new Error(
      `Duplicate invoice counters detected: ${JSON.stringify(duplicateCounters)}`,
    );
  }

  const businessCount = await businesses.countDocuments();
  const existingCounterCount = await counters.countDocuments();
  const allBusinesses = await businesses
    .find({}, { projection: { _id: 1 } })
    .toArray();

  const missingBusinessPlans: Array<{
    businessId: mongoose.Types.ObjectId;
    sequence: number;
  }> = [];

  for (const business of allBusinesses) {
    const existingCounter = await counters.findOne({
      businessId: business._id,
    });

    if (existingCounter) continue;

    const existingSales = await sales
      .find(
        { businessId: business._id },
        { projection: { invoiceNumber: 1 } },
      )
      .toArray();

    let maxSequence = 0;

    for (const sale of existingSales) {
      const invoiceNumber = sale.invoiceNumber;

      if (
        typeof invoiceNumber !== "string" ||
        !invoiceNumber.startsWith("INV-")
      ) {
        continue;
      }

      const match = /^INV-(\d+)$/.exec(invoiceNumber);

      if (!match) {
        throw new Error(
          `Invalid invoice number "${invoiceNumber}" for business ${business._id}. Manual review required.`,
        );
      }

      const sequence = Number(match[1]);

      if (!Number.isSafeInteger(sequence)) {
        throw new Error(
          `Invoice number sequence is invalid for business ${business._id}: ${invoiceNumber}`,
        );
      }

      maxSequence = Math.max(maxSequence, sequence);
    }

    missingBusinessPlans.push({
      businessId: business._id,
      sequence: maxSequence,
    });
  }

  console.log(`Businesses found: ${businessCount}`);
  console.log(`Existing counters: ${existingCounterCount}`);
  console.log(`Missing counters: ${missingBusinessPlans.length}`);

  if (dryRun) {
    console.log("\n=== Planned Changes ===");

    if (missingBusinessPlans.length > 0) {
      for (const plan of missingBusinessPlans) {
        console.log(
          `Would initialize business ${plan.businessId} with sequence ${plan.sequence}.`,
        );
      }
    } else {
      console.log("No missing invoice counters.");
    }

    if (equivalentIndex) {
      console.log(`Unique index already exists: ${equivalentIndex.name}`);
    } else {
      console.log(
        "Would create unique index: business_invoice_counter_unique",
      );
    }

    console.log("\nDry run only. No database changes were made.");
    return;
  }

  if (
    !(await db.listCollections({ name: "invoicecounters" }).hasNext())
  ) {
    await db.createCollection("invoicecounters");
    console.log("Created invoicecounters collection.");
  }

  if (missingBusinessPlans.length > 0) {
    const now = new Date();

    const documents = missingBusinessPlans.map((plan) => ({
      businessId: plan.businessId,
      sequence: plan.sequence,
      createdAt: now,
      updatedAt: now,
    }));

    await counters.insertMany(documents, { ordered: true });

    console.log(`Initialized ${documents.length} invoice counters.`);
  }

  if (!equivalentIndex) {
    await counters.createIndex(
      { businessId: 1 },
      {
        unique: true,
        name: "business_invoice_counter_unique",
      },
    );

    console.log("Created unique business counter index.");
  } else {
    console.log("Equivalent unique index already exists.");
  }

  console.log("\nInvoice counters are ready.");
}

main()
  .catch((error: unknown) => {
    console.error("\nMigration failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await database.disconnect();
  });
