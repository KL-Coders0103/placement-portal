import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/**
 * Private S3-compatible storage adapter (MinIO locally, any S3 elsewhere).
 *
 * Rules (SECURITY_GUIDELINES.md §6):
 *   - Bucket is private. No public ACL is ever set.
 *   - Object keys are server-generated (never user-supplied).
 *   - Downloads require a fresh signed URL, issued only after authorization.
 *   - Upload uses presigned PUT URLs so the browser talks directly to storage
 *     (API never proxies file bytes).
 */

let _client: S3Client | null = null;

interface StorageConfig {
  endpoint: string;
  bucket: string;
  region: string;
  forcePathStyle: boolean;
  accessKey: string;
  secretKey: string;
}

let _config: StorageConfig | null = null;

export function initStorage(config: StorageConfig): void {
  _config = config;
  _client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKey,
      secretAccessKey: config.secretKey,
    },
  });
}

function client(): S3Client {
  if (!_client) {
    throw new Error('Storage not initialized. Call initStorage() at startup.');
  }
  return _client;
}

function bucket(): string {
  if (!_config) {
    throw new Error('Storage not initialized.');
  }
  return _config.bucket;
}

/**
 * Generate a presigned PUT URL for direct browser upload.
 * Expires in 5 minutes.
 */
export async function presignUpload(
  objectKey: string,
  contentType: string,
  maxBytes: number,
): Promise<string> {
  // Do NOT include ContentLength in the signed command.
  // Signing ContentLength forces every upload to match that exact byte size,
  // breaking any client that doesn't set Content-Length (like PowerShell).
  // Size is enforced after upload via headObject() in completeUpload().
  void maxBytes;
  const command = new PutObjectCommand({
    Bucket: bucket(),
    Key: objectKey,
    ContentType: contentType,
  });
  return getSignedUrl(client(), command, { expiresIn: 300 });
}

/**
 * Generate a presigned GET URL for authorized download.
 * Expires in 5 minutes.
 */
export async function presignDownload(
  objectKey: string,
  expiresInSeconds = 300,
): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: bucket(),
    Key: objectKey,
  });
  return getSignedUrl(client(), command, { expiresIn: expiresInSeconds });
}

/**
 * Check whether an object exists. Returns size on success, null on 404.
 */
export async function headObject(objectKey: string): Promise<{ size: number } | null> {
  try {
    const result = await client().send(
      new HeadObjectCommand({ Bucket: bucket(), Key: objectKey }),
    );
    return { size: result.ContentLength ?? 0 };
  } catch {
    return null;
  }
}

/**
 * Stream object bytes for server-side processing (scan).
 */
export async function getObjectBytes(objectKey: string): Promise<Buffer> {
  const result = await client().send(
    new GetObjectCommand({ Bucket: bucket(), Key: objectKey }),
  );
  if (!result.Body) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  for await (const chunk of result.Body as AsyncIterable<Uint8Array>) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

/**
 * Delete an object. Idempotent.
 */
export async function deleteObject(objectKey: string): Promise<void> {
  await client().send(new DeleteObjectCommand({ Bucket: bucket(), Key: objectKey }));
}