import {
  DeleteObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

import CONFIG from "../../config";

// Create an S3 client
const s3Client = new S3Client({
  region: CONFIG.HOST_AWS_REGION ?? "eu-west-2",
  credentials: {
    accessKeyId: CONFIG.HOST_AWS_ACCESS_KEY ?? "",
    secretAccessKey: CONFIG.HOST_AWS_SECRET_KEY ?? "",
  },
});

const getBucket = (): string =>
  CONFIG.IS_DEV
    ? (CONFIG.HOST_AWS_S3_BUCKET_NAME_DEV as string)
    : (CONFIG.HOST_AWS_S3_BUCKET_NAME_PROD as string);

const uploadFileToS3 = async (
  fileName: string,
  buffer: Buffer,
  contentType: string,
): Promise<string> => {
  try {
    const bucket = getBucket();
    const putObjectCommand = new PutObjectCommand({
      Bucket: bucket,
      Key: fileName,
      Body: buffer,
      ContentType: contentType,
    });

    await s3Client.send(putObjectCommand);

    return `https://${bucket}.s3.${CONFIG.HOST_AWS_REGION}.amazonaws.com/${fileName}`;
  } catch (error) {
    throw new Error("❌ Failed to upload file to AmazonS3!", {
      cause: error,
    });
  }
};

const listObjectKeys = async (
  bucket: string,
  prefix: string,
): Promise<string[]> => {
  const keys: string[] = [];
  let continuationToken: string | undefined;
  do {
    const command = new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: prefix,
      ContinuationToken: continuationToken,
    });
    const response = await s3Client.send(command);
    if (response.Contents) {
      for (const obj of response.Contents) {
        if (obj.Key) keys.push(obj.Key);
      }
    }
    continuationToken = response.IsTruncated
      ? response.NextContinuationToken
      : undefined;
  } while (continuationToken);
  return keys;
};

const deleteObject = async (bucket: string, key: string): Promise<void> => {
  try {
    await s3Client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );
  } catch (error) {
    throw new Error(`❌ Failed to delete object ${key} from S3`, {
      cause: error,
    });
  }
};

export { deleteObject, getBucket, listObjectKeys, uploadFileToS3 };
