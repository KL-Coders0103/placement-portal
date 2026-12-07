import {
  S3Client,
  GetObjectCommand,
  DeleteObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';

let _client: S3Client | null = null;
let _bucket = '';

interface StorageConfig {
  endpoint: string;
  bucket: string;
  region: string;
  forcePathStyle: boolean;
  accessKey: string;
  secretKey: string;
}

export function initStorage(config: StorageConfig): void {
  _bucket = config.bucket;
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
  if (!_client) throw new Error('Storage not initialized.');
  return _client;
}

export async function getObjectBytes(objectKey: string): Promise<Buffer> {
  const result = await client().send(
    new GetObjectCommand({ Bucket: _bucket, Key: objectKey }),
  );
  if (!result.Body) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  for await (const chunk of result.Body as AsyncIterable<Uint8Array>) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

export async function deleteObject(objectKey: string): Promise<void> {
  await client().send(new DeleteObjectCommand({ Bucket: _bucket, Key: objectKey }));
}

export async function uploadBuffer(
  objectKey: string,
  buffer: Buffer,
  contentType: string,
): Promise<void> {
  await client().send(
    new PutObjectCommand({
      Bucket: _bucket,
      Key: objectKey,
      Body: buffer,
      ContentType: contentType,
    }),
  );
}