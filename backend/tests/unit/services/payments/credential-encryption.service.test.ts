import { describe, expect, it } from "vitest";

import {
  PaymentCredentialEncryptionService,
} from "../../../../src/services/payments/credential-encryption.service";

const TEST_KEY = "0123456789abcdef".repeat(4);

describe("PaymentCredentialEncryptionService", () => {
  const service = new PaymentCredentialEncryptionService(() => TEST_KEY);

  it("encrypts and decrypts credentials correctly", () => {
    const credential = "sandbox-api-key-example";

    const encrypted = service.encrypt(credential);

    expect(encrypted).not.toContain(credential);
    expect(service.decrypt(encrypted)).toBe(credential);
  });

  it("generates a different IV for each encryption", () => {
    const first = service.encrypt("same-credential");
    const second = service.encrypt("same-credential");

    expect(first).not.toBe(second);
    expect(first.split(".")[1]).not.toBe(second.split(".")[1]);
  });

  it("rejects a modified encrypted payload", () => {
    const encrypted = service.encrypt("api-secret");
    const parts = encrypted.split(".");

    parts[3] = `${parts[3][0] === "A" ? "B" : "A"}${parts[3].slice(1)}`;

    expect(() => service.decrypt(parts.join("."))).toThrow(
      "Unable to decrypt payment credentials.",
    );
  });

  it("rejects an incorrect encryption key", () => {
    const encrypted = service.encrypt("api-secret");

    const wrongKeyService = new PaymentCredentialEncryptionService(
      () => "abcdef0123456789".repeat(4),
    );

    expect(() => wrongKeyService.decrypt(encrypted)).toThrow(
      "Unable to decrypt payment credentials.",
    );
  });

  it("rejects malformed payloads", () => {
    expect(() => service.decrypt("invalid-payload")).toThrow(
      "Invalid encrypted payment credential payload.",
    );
  });

  it("rejects an unsupported payload version", () => {
    const encrypted = service.encrypt("api-secret");
    const unsupported = encrypted.replace(/^v1\./, "v2.");

    expect(() => service.decrypt(unsupported)).toThrow(
      "Invalid encrypted payment credential payload.",
    );
  });

  it("rejects missing encryption keys", () => {
    const serviceWithoutKey = new PaymentCredentialEncryptionService(
      () => undefined,
    );

    expect(() => serviceWithoutKey.encrypt("api-secret")).toThrow(
      "Payment credential encryption key is not configured.",
    );
  });

  it("rejects keys with an invalid format", () => {
    const serviceWithInvalidKey = new PaymentCredentialEncryptionService(
      () => "not-a-valid-key",
    );

    expect(() => serviceWithInvalidKey.encrypt("api-secret")).toThrow(
      "Payment credential encryption key must be 64 hexadecimal characters.",
    );
  });

  it("rejects empty plaintext", () => {
    expect(() => service.encrypt("")).toThrow(
      "Payment credential plaintext must not be empty.",
    );
  });
});
