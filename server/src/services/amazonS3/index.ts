import {
  createS3Storage,
  readS3EnvConfig,
  type S3Storage,
} from "@yasserzakywafaa/server-core";

import CONFIG from "../../config";

/**
 * S3 storage from server-core, configured from HOST_AWS_*.
 * Keys passed here are relative to the env prefix (meterz/meterz-<env>);
 * shared public files live under the assets prefix (meterz/assets).
 * Files of users, projects, workspaces and visitors go through services/media.ts.
 * The stage follows CONFIG.IS_DEV, as before.
 */
let storage: S3Storage | undefined;
export const getS3 = (): S3Storage =>
  (storage ??= createS3Storage(
    readS3EnvConfig(process.env, { stage: CONFIG.IS_DEV ? "dev" : "prod" }),
  ));
