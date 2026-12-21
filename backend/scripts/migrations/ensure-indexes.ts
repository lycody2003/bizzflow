import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import mongoose from "mongoose";

import database from "../../src/configs/database";

const args = process.argv.slice(2);
const testDatabase = args.includes("--test");
const dryRun = args.includes("--dry-run");
const execute = args.includes("--execute");
const validArgs = new Set(["--dry-run", "--execute", "--test"]);

if (
  args.some((arg) => !validArgs.has(arg)) ||
  dryRun === execute
) {
  console.error(
    "Usage: npx tsx scripts/migrations/ensure-indexes.ts -- [--test] --dry-run | --execute",
  );
  process.exit(1);
}

interface IndexSpec {
  name: string;
  unique: boolean;
}

function listIndexSpecs(Model: any): IndexSpec[] {
  return Model.schema.indexes().map(([, options]: [unknown, any]) => ({
    name: String(options?.name ?? "(unnamed)"),
    unique: Boolean(options?.unique),
  }));
}

function safeErrorSummary(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const code =
      "code" in error && typeof error.code === "number"
        ? ` code=${error.code}`
        : "";
    const name = "name" in error ? String(error.name) : "Error";

    return `${name}${code}`;
  }

  return "UnknownError";
}

async function main(): Promise<void> {
  await database.connect({ test: testDatabase });

  const modelsDirectory = fileURLToPath(
    new URL("../../src/models", import.meta.url),
  );
  const modelFiles = readdirSync(modelsDirectory)
    .filter((file) => file.endsWith(".model.ts") && !file.includes(".test."))
    .sort();

  console.log(`Mode: ${dryRun ? "DRY RUN" : "EXECUTE"}`);
  console.log(`Database: ${mongoose.connection.name}`);
  console.log(`Models: ${modelFiles.length}`);

  let failed = false;

  try {
    for (const file of modelFiles) {
      const moduleUrl = pathToFileURL(join(modelsDirectory, file)).href;
      const loaded = await import(moduleUrl);
      const Model = loaded.default;

      if (!Model?.schema || typeof Model.createIndexes !== "function") {
        throw new Error(`No Mongoose model exported by ${file}`);
      }

      const specs = listIndexSpecs(Model);
      const collectionName = Model.collection.collectionName;

      if (dryRun) {
        for (const spec of specs) {
          console.log(
            `${collectionName}.${spec.name}${spec.unique ? " (unique)" : ""}`,
          );
        }
        continue;
      }

      try {
        await Model.createIndexes();
        console.log(`${collectionName}: ${specs.length} schema indexes ensured`);
      } catch (error) {
        failed = true;
        console.error(
          `${collectionName}: index creation failed (${safeErrorSummary(error)})`,
        );
      }
    }
  } finally {
    await database.disconnect();
  }

  if (failed) {
    console.error("Index migration failed. Resolve duplicate or conflicting data, then retry.");
    process.exitCode = 1;
  } else if (dryRun) {
    console.log("Dry run complete. No database changes were made.");
  } else {
    console.log("All declared indexes are ready.");
  }
}

main().catch((error) => {
  console.error(`Index migration failed (${safeErrorSummary(error)})`);
  process.exitCode = 1;
});
