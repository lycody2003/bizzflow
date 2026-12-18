import mongoose from "mongoose";
import database from "../../../src/configs/database";
import configEnv from "../../../src/configs/env";

const EXPECTED_TEST_DATABASE = "bizzflow_test";

export async function connectTestDatabase() {
  if (configEnv.MONGODB_TEST_DATABASE !== EXPECTED_TEST_DATABASE) {
    throw new Error(
      `Unsafe test database configuration: expected ${EXPECTED_TEST_DATABASE}`,
    );
  }

  if (configEnv.MONGODB_DATABASE === EXPECTED_TEST_DATABASE) {
    throw new Error(
      "Test database must not be the same as the normal database.",
    );
  }

  await database.connect({ test: true });

  if (mongoose.connection.name !== EXPECTED_TEST_DATABASE) {
    const actualDatabase = mongoose.connection.name;
    await database.disconnect();

    throw new Error(
      `Connected to unexpected database: ${actualDatabase}`,
    );
  }

  return mongoose.connection;
}

export async function disconnectTestDatabase() {
  await database.disconnect();
}
