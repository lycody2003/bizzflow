import mongoose from "mongoose";

import configEnv from "../src/configs/env";
import SuperAdmin from "../src/models/super-admin.model";
import SuperAdminRefreshToken from "../src/models/super-admin-refresh-token.model";
import passwordService from "../src/services/auth/password.service";

function getArg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

function printUsage(): never {
  console.error(
    [
      "Usage:",
      "  npm run seed:superadmin -- --email admin@example.com --password 'YourStrongPassword123!' --firstName BizzFlow --lastName Admin",
      "",
      "If the email already exists, this updates the name, password and status to active.",
      "Use --test to seed the test database instead.",
    ].join("\n"),
  );
  process.exit(1);
}

async function main() {
  const email = getArg("email")?.trim().toLowerCase();
  const password = getArg("password");
  const firstName = (getArg("firstName") ?? "BizzFlow").trim();
  const lastName = (getArg("lastName") ?? "Admin").trim();
  const useTestDatabase = process.argv.includes("--test");

  if (!email || !password || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    printUsage();
  }

  if (password.length < 8 || password.length > 72) {
    console.error("Password must be between 8 and 72 characters.");
    process.exit(1);
  }

  if (!firstName || !lastName) {
    console.error("First name and last name are required.");
    process.exit(1);
  }

  await mongoose.connect(configEnv.MONGODB_URI, {
    dbName: useTestDatabase
      ? configEnv.MONGODB_TEST_DATABASE
      : configEnv.MONGODB_DATABASE,
  });

  try {
    const passwordHash = await passwordService.hashPassword(password);
    const existing = await SuperAdmin.findOne({ email }).select("_id");

    if (existing) {
      existing.firstName = firstName;
      existing.lastName = lastName;
      existing.passwordHash = passwordHash;
      existing.tokenVersion = (existing.tokenVersion ?? 0) + 1;
      existing.status = "active";
      await existing.save();
      await SuperAdminRefreshToken.updateMany(
        {
          adminId: existing._id,
          revokedAt: null,
        },
        { $set: { revokedAt: new Date() } },
      );

      console.log(`Super admin password reset for ${email}.`);
    } else {
      await SuperAdmin.create({
        firstName,
        lastName,
        email,
        passwordHash,
        status: "active",
      });

      console.log(`Super admin created for ${email}.`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error("Unable to seed super admin:", error);
  process.exitCode = 1;
});
