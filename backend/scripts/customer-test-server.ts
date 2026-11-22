import app from "../src/app";
import database from "../src/configs/database";
import configEnv from "../src/configs/env";

const TEST_PORT = 5051;

async function start(): Promise<void> {
  try {
    await database.connect({ test: true });

    const server = app.listen(TEST_PORT, () => {
      console.log("--------------------------------");
      console.log("BizzFlow Customer Test Server");
      console.log(`Environment: ${configEnv.NODE_ENV}`);
      console.log(`Database: ${configEnv.MONGODB_TEST_DATABASE}`);
      console.log(`Port: ${TEST_PORT}`);
      console.log(`API: http://localhost:${TEST_PORT}${configEnv.API_BASE_PATH}`);
      console.log("--------------------------------");
    });

    const shutdown = async () => {
      console.log("Shutting down Customer Test Server...");

      server.close(async (error) => {
        if (error) {
          console.error("HTTP Server shutdown failed:", error);
          process.exitCode = 1;
        }

        try {
          await database.disconnect();
        } catch (disconnectError) {
          console.error("Database shutdown failed:", disconnectError);
          process.exitCode = 1;
        }
      });
    };

    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  } catch (error) {
    console.error("Failed to start Customer Test Server:", error);
    await database.disconnect();
    process.exitCode = 1;
  }
}

void start();
