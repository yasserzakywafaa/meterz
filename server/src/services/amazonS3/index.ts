import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

import CONFIG from "../../config";
import fs from "fs";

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
  filePath: string
): Promise<string> => {
  try {
    // Read file content
    const fileContent = fs.readFileSync(filePath);

    // Create a command to put object to S3
    const putObjectCommand = new PutObjectCommand({
      Bucket: CONFIG.IS_DEV
        ? CONFIG.HOST_AWS_S3_BUCKET_NAME_DEV
        : CONFIG.HOST_AWS_S3_BUCKET_NAME_PROD,
      Key: `${fileName}`,
      Body: fileContent,
      ContentType: "image/png",
    });

    // Execute the command
    await s3Client.send(putObjectCommand);

    // Return the URL of the uploaded file
    return CONFIG.IS_DEV
      ? `https://${CONFIG.HOST_AWS_S3_BUCKET_NAME_DEV}.s3.${CONFIG.HOST_AWS_REGION}.amazonaws.com/${fileName}`
      : `https://${CONFIG.HOST_AWS_S3_BUCKET_NAME_PROD}.s3.${CONFIG.HOST_AWS_REGION}.amazonaws.com/${fileName}`;
  } catch (error) {
    throw new Error("❌ Failed to upload file to AmazonS3!", {
      cause: error,
    });
  }
};

export { uploadFileToS3 };
