import type { MediaDetails } from '@/core/media/schema';

export interface ProbeResult {
  details: MediaDetails;
  thumbnail: Blob | null;
  fingerprint: string | null;
}

export type ProbeFailure = 'empty' | 'unsupported' | 'unreadable';

export type ProbeResponse = { ok: true; result: ProbeResult } | { ok: false; reason: ProbeFailure };
