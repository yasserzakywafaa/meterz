import { describe, expect, it } from "vitest";

describe("email logo URL", () => {
  it("is a virtual-hosted URL under the assets prefix", async () => {
    process.env.HOST_AWS_REGION = "eu-central-1";
    process.env.HOST_AWS_S3_BUCKET_NAME = "swisslii-meterz";
    process.env.HOST_AWS_S3_KEY_PREFIX_DEV = "meterz/meterz-dev";
    process.env.HOST_AWS_S3_KEY_PREFIX_PROD = "meterz/meterz-prod";
    process.env.HOST_AWS_S3_ASSETS_PREFIX = "meterz/assets";
    const { getLogoUrl } = await import("../emailTemplateService");
    expect(getLogoUrl()).toBe(
      "https://swisslii-meterz.s3.eu-central-1.amazonaws.com/meterz/assets/logo/meterz_logo.webp",
    );
  });
});
