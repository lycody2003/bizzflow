import { describe, expect, it } from "vitest";

import {
  detectAllowedImageMime,
  matchesAllowedImageType,
} from "../../../src/shared/helpers/image-file.helper";

describe("image file signature validation", () => {
  it("detects supported image signatures", () => {
    expect(
      detectAllowedImageMime(
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]),
      ),
    ).toBe("image/jpeg");
    expect(
      detectAllowedImageMime(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
      ),
    ).toBe("image/png");
    expect(
      detectAllowedImageMime(
        Buffer.from("RIFF0000WEBP", "ascii"),
      ),
    ).toBe("image/webp");
  });

  it("rejects declared MIME types that do not match the file signature", () => {
    const htmlBuffer = Buffer.from("<html>not an image</html>", "utf8");

    expect(detectAllowedImageMime(htmlBuffer)).toBeNull();
    expect(matchesAllowedImageType("image/png", htmlBuffer)).toBe(false);
    expect(
      matchesAllowedImageType(
        "image/jpeg",
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
      ),
    ).toBe(false);
  });
});
