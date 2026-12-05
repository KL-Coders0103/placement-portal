/**
 * Malware scanner adapter.
 *
 * Phase 04 uses a MOCK scanner — it validates the PDF signature and marks
 * clean. Phase 14 swaps this for a real ClamAV adapter. All callers use
 * the same interface, so the swap is a one-file change.
 */
import { fileTypeFromBuffer } from 'file-type';

export type ScanResult = 'clean' | 'rejected';

const ALLOWED_MIME = new Set(['application/pdf']);
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Validate a file buffer.
 *
 * Real-world check: read magic bytes with file-type, confirm it's actually a PDF.
 * This prevents an attacker from uploading a .exe renamed to .pdf.
 */
export async function scanFile(buffer: Buffer): Promise<ScanResult> {
  if (buffer.length === 0) return 'rejected';
  if (buffer.length > MAX_BYTES) return 'rejected';

  const detected = await fileTypeFromBuffer(buffer);
  if (!detected) return 'rejected';
  if (!ALLOWED_MIME.has(detected.mime)) return 'rejected';

  // Mock scanner: PDF signature verified — treat as clean.
  // Real ClamAV would also run a scan here.
  return 'clean';
}