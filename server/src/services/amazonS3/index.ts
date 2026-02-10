import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

import CONFIG from "../../config";

// Create an S3 client
const s3Client = new S3Client({
  region: CONFIG.HOST_AWS_REGION ?? "eu-west-2",
  credentials: {
    accessKeyId: CONFIG.HOST_AWS_ACCESS_KEY ?? "",
    secretAccessKey: CONFIG.HOST_AWS_SECRET_KEY ?? "",
  },
});

const uploadFileToS3 = async (
  fileName: string,
  buffer: Buffer,
  contentType: string,
): Promise<string> => {
  try {
    const bucket = CONFIG.IS_DEV
      ? CONFIG.HOST_AWS_S3_BUCKET_NAME_DEV
      : CONFIG.HOST_AWS_S3_BUCKET_NAME_PROD;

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

export { uploadFileToS3 };
