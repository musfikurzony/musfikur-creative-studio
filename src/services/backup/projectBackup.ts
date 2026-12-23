import * as z from 'zod';
import { MAX_FILE_BYTES, mediaItemSchema, type MediaItem } from '@/core/media/schema';
import { SNIFF_BYTES, sniffMedia } from '@/core/media/sniff';
import { parseProject } from '@/core/project/migrations';
import type { Project } from '@/core/project/schema';

/**
 * One file holding a project and its media:
 *
 *   8 bytes  "MCSPROJ1"
 *   4 bytes  length of the description, little-endian
 *   n bytes  description as JSON: the project, and the details and byte length of each file
 *   ...      the media files and thumbnails, one after another
 *
 * Media is joined and split with Blob, which the browser keeps on disk, so a large project
 * is never loaded into memory.
 */
const MAGIC = 'MCSPROJ1';
const HEADER_BYTES = MAGIC.length + 4;
const MAX_DESCRIPTION_BYTES = 64 * 1024 * 1024;

export const BACKUP_EXTENSION = '.mcsproj';

export interface BackupMedia {
  item: MediaItem;
  file: Blob;
  thumbnail: Blob | null;
}

export interface Backup {
  project: Project;
  media: BackupMedia[];
}

const descriptionSchema = z.object({
  project: z.unknown(),
  media: z.array(
    z.object({
      item: mediaItemSchema,
      thumbnailBytes: z.int().nonnegative().max(10 * 1024 * 1024),
    }),
  ),
});

export function writeBackup({ project, media }: Backup): Blob {
  const description = new TextEncoder().encode(
    JSON.stringify({
      project,
      media: media.map(({ item, thumbnail }) => ({ item, thumbnailBytes: thumbnail?.size ?? 0 })),
    }),
  );
  const length = new DataView(new ArrayBuffer(4));
  length.setUint32(0, description.byteLength, true);
  return new Blob(
    [MAGIC, length.buffer, description, ...media.flatMap(({ file, thumbnail }) => (thumbnail ? [file, thumbnail] : [file]))],
    { type: 'application/octet-stream' },
  );
}

/** Treats the file as untrusted: everything is checked before any of it is used. */
export async function readBackup(backup: Blob): Promise<Backup> {
  const header = await backup.slice(0, HEADER_BYTES).arrayBuffer();
  if (header.byteLength < HEADER_BYTES || new TextDecoder().decode(header.slice(0, MAGIC.length)) !== MAGIC) {
    throw new Error('This isn’t a Musfikur Creative Studio backup.');
  }
  const descriptionBytes = new DataView(header).getUint32(MAGIC.length, true);
  let offset = HEADER_BYTES + descriptionBytes;
  if (descriptionBytes > MAX_DESCRIPTION_BYTES || offset > backup.size) throw damaged();

  let description: z.infer<typeof descriptionSchema>;
  try {
    description = descriptionSchema.parse(JSON.parse(await backup.slice(HEADER_BYTES, offset).text()));
  } catch (error) {
    throw damaged(error);
  }
  const project = parseProject(description.project);

  const take = (size: number, type: string) => {
    if (offset + size > backup.size) throw damaged();
    const part = backup.slice(offset, offset + size, type);
    offset += size;
    return part;
  };
  const media: BackupMedia[] = [];
  for (const { item, thumbnailBytes } of description.media) {
    if (item.sizeBytes > MAX_FILE_BYTES) throw damaged();
    const file = take(item.sizeBytes, item.mimeType);
    const thumbnail = thumbnailBytes ? take(thumbnailBytes, 'image/webp') : null;
    // The description could claim anything, so check that the bytes really are that sort of media.
    const sniffed = sniffMedia(new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer()));
    const matches = item.kind === 'image' ? sniffed?.type === 'image' && sniffed.mimeType === item.mimeType : sniffed?.type === 'av';
    if (!matches) throw damaged();
    media.push({ item, file, thumbnail });
  }
  if (offset !== backup.size) throw damaged();
  return { project, media };
}

const damaged = (cause?: unknown) =>
  new Error('This backup is incomplete or damaged. Try downloading or copying it again.', { cause });
