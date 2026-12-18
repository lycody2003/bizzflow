import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

import configEnv from "@configs/env";

type EncryptionKeyProvider = () => string | undefined;

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const PAYLOAD_VERSION = "v1";

export class PaymentCredentialEncryptionService {
  constructor(
    private readonly encryptionKeyProvider: EncryptionKeyProvider = () =>
      configEnv.PAYMENT_CREDENTIAL_ENCRYPTION_KEY,
  ) {}

  private getEncryptionKey(): Buffer {
    const value = this.encryptionKeyProvider();

    if (!value) {
      throw new Error(
        "Payment credential encryption key is not configured.",
      );
    }

    if (!/^[a-fA-F0-9]{64}$/.test(value)) {
      throw new Error(
        "Payment credential encryption key must be 64 hexadecimal characters.",
      );
    }

    return Buffer.from(value, "hex");
  }

  encrypt(plaintext: string): string {
    if (typeof plaintext !== "string" || plaintext.length === 0) {
      throw new Error("Payment credential plaintext must not be empty.");
    }

    const key = this.getEncryptionKey();
    const iv = randomBytes(IV_LENGTH);

    const cipher = createCipheriv(ALGORITHM, key, iv);

    const ciphertext = Buffer.concat([
      cipher.update(plaintext, "utf8"),
      cipher.final(),
    ]);

    const authTag = cipher.getAuthTag();

    return [
      PAYLOAD_VERSION,
      iv.toString("base64url"),
      authTag.toString("base64url"),
      ciphertext.toString("base64url"),
    ].join(".");
  }

  decrypt(payload: string): string {
    const key = this.getEncryptionKey();

    if (typeof payload !== "string") {
      throw new Error("Invalid encrypted payment credential payload.");
    }

    const parts = payload.split(".");

    if (
      parts.length !== 4 ||
      parts[0] !== PAYLOAD_VERSION ||
      !/^[A-Za-z0-9_-]+$/.test(parts[1]) ||
      !/^[A-Za-z0-9_-]+$/.test(parts[2]) ||
      !/^[A-Za-z0-9_-]+$/.test(parts[3])
    ) {
      throw new Error("Invalid encrypted payment credential payload.");
    }

    const iv = Buffer.from(parts[1], "base64url");
    const authTag = Buffer.from(parts[2], "base64url");
    const ciphertext = Buffer.from(parts[3], "base64url");

    if (
      iv.length !== IV_LENGTH ||
      authTag.length !== AUTH_TAG_LENGTH ||
      ciphertext.length === 0
    ) {
      throw new Error("Invalid encrypted payment credential payload.");
    }

    try {
      const decipher = createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(authTag);

      const plaintext = Buffer.concat([
        decipher.update(ciphertext),
        decipher.final(),
      ]);

      return plaintext.toString("utf8");
    } catch {
      throw new Error(
        "Unable to decrypt payment credentials. The payload may be invalid or the encryption key may be incorrect.",
      );
    }
  }
}

export default new PaymentCredentialEncryptionService();
