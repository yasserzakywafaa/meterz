import {
  createS3Storage,
  readS3EnvConfig,
  type S3Storage,
} from "@yasserzakywafaa/server-core";

import CONFIG from "../../config";
import type { Readable } from "stream";

/**
 * S3 storage from server-core, configured from HOST_AWS_*.
 * Keys passed here are relative to the env prefix (meterz/meterz-<env>);
 * shared public files live under the assets prefix (meterz/assets).
 * The stage follows CONFIG.IS_DEV, as before.
 */
let storage: S3Storage | undefined;
export const getS3 = (): S3Storage =>
  (storage ??= createS3Storage(
    readS3EnvConfig(process.env, { stage: CONFIG.IS_DEV ? "dev" : "prod" }),
  ));

const getBucket = (): string => getS3().bucket;

const uploadFileToS3 = async (
  fileName: string,
  buffer: Buffer,
  contentType: string,
): Promise<string> => {
  try {
    const { url } = await getS3().upload({ key: fileName, body: buffer, contentType });
    return url;
  } catch (error) {
    throw new Error("❌ Failed to upload file to AmazonS3!", {
      cause: error,
    });
  }
};

const listObjectKeys = async (prefix: string): Promise<string[]> =>
  getS3().listKeys(prefix);

const deleteObject = async (key: string): Promise<void> => {
  try {
    await getS3().deleteObject(key);
  } catch (error) {
    throw new Error(`❌ Failed to delete object ${key} from S3`, {
      cause: error,
    });
  }
};

/**
 * Get a readable stream for an S3 object by key (relative to key prefix).
 * Useful to download files from S3.
 */
const getObjectStream = async (
  key: string,
): Promise<{ body: Readable; contentType?: string }> => {
  const { body, contentType } = await getS3().getObjectStream(key);
  return { body, contentType };
};

export {
  deleteObject,
  getBucket,
  getObjectStream,
  listObjectKeys,
  uploadFileToS3,
};
