import * as z from 'zod';
import type { Micros } from '../time/micros';

export const mediaKinds = ['audio', 'video', 'image'] as const;
export type MediaKind = (typeof mediaKinds)[number];

export const MAX_FILE_BYTES = 4 * 1024 ** 3;
export const MAX_MEDIA_NAME_LENGTH = 200;

const positiveInt = z.int().positive();

/** What the app knows about a file in the library. The file itself is stored separately. */
export const mediaItemSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  kind: z.enum(mediaKinds),
  name: z.string().min(1).max(MAX_MEDIA_NAME_LENGTH),
  mimeType: z.string().regex(/^(audio|video|image|application)\/[\w.+-]+$/),
  sizeBytes: positiveInt,
  duration: z.int().nonnegative().transform((value) => value as Micros).nullable(),
  /** Size as displayed, after rotation. */
  width: positiveInt.nullable(),
  height: positiveInt.nullable(),
  frameRate: z.number().positive().nullable(),
  videoCodec: z.string().nullable(),
  audioCodec: z.string().nullable(),
  sampleRate: positiveInt.nullable(),
  channels: positiveInt.nullable(),
  /** False when this browser had no decoder for the file at import time. */
  decodable: z.boolean(),
  /** Identifies the content, to spot files imported twice. Null when the browser could not compute it. */
  fingerprint: z.string().nullable(),
  importedAt: z.int(),
});

export type MediaItem = z.infer<typeof mediaItemSchema>;

/** The part of a MediaItem that comes from reading the file. */
export type MediaDetails = Pick<
  MediaItem,
  | 'kind'
  | 'mimeType'
  | 'duration'
  | 'width'
  | 'height'
  | 'frameRate'
  | 'videoCodec'
  | 'audioCodec'
  | 'sampleRate'
  | 'channels'
  | 'decodable'
>;

/** File names are shown to the user but never used to decide anything. */
export function cleanMediaName(fileName: string): string {
  // eslint-disable-next-line no-control-regex
  const name = fileName.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  return name.slice(0, MAX_MEDIA_NAME_LENGTH) || 'Unnamed file';
}
