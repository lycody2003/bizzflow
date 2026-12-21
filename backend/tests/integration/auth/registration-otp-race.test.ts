import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import emailService from "../../../src/services/email/email.service";
import registrationRequestService from "../../../src/services/registration/registration-request.service";
import RegistrationRequest from "../../../src/models/registration-request.model";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../sales/sales.test-setup";

const email = `otp-race-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
const password = "OtpRacePassword123!";

describe("Registration OTP attempt race protection", () => {
  beforeAll(async () => {
    await connectTestDatabase();
    await RegistrationRequest.deleteMany({ email });
  });

  afterAll(async () => {
    await RegistrationRequest.deleteMany({ email });
    await disconnectTestDatabase();
  });

  it("caps concurrent wrong guesses at five and keeps the OTP locked", async () => {
    const otpSpy = vi
      .spyOn(emailService, "sendRegistrationOtp")
      .mockResolvedValue(undefined);

    await registrationRequestService.startRegistration({
      firstName: "Race",
      lastName: "Tester",
      email,
      password,
      requestType: "new_business",
      businessName: "OTP Race Test",
    });

    const otp = (otpSpy.mock.calls[0][0] as { otp: string }).otp;
    const wrongOtp = otp === "000000" ? "111111" : "000000";

    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () =>
        registrationRequestService.verifyRegistrationOtp({
          email,
          otp: wrongOtp,
        }),
      ),
    );

    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    const statusCounts = rejected.reduce<Record<number, number>>(
      (counts, result) => {
        const status = Number((result.reason as { statusCode?: number })?.statusCode);
        counts[status] = (counts[status] ?? 0) + 1;
        return counts;
      },
      {},
    );

    expect(rejected).toHaveLength(8);
    expect(statusCounts[400]).toBe(5);
    expect(statusCounts[429]).toBe(3);

    const stored = await RegistrationRequest.findOne({ email }).select(
      "+otpHash",
    );

    expect(stored?.status).toBe("pending_email");
    expect(stored?.otpAttempts).toBe(5);
    expect(stored?.otpHash).toBeTruthy();

    await expect(
      registrationRequestService.verifyRegistrationOtp({ email, otp }),
    ).rejects.toMatchObject({ statusCode: 429 });
  });
});
