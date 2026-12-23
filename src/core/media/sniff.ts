/** How many bytes from the start of a file are needed to recognize it. */
export const SNIFF_BYTES = 64;

export type Sniffed = { type: 'image'; mimeType: string } | { type: 'av' };

/**
 * Recognizes a file by its content. File names and extensions are never trusted.
 *
 * Audio and video share containers (an MP4 can be either), so those are only marked
 * "av" here. The media worker then reads the tracks to find out which it is.
 */
export function sniffMedia(bytes: Uint8Array): Sniffed | undefined {
  const ascii = (offset: number, length: number) => String.fromCharCode(...bytes.subarray(offset, offset + length));
  const startsWith = (...expected: number[]) => expected.every((byte, index) => bytes[index] === byte);

  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { type: 'image', mimeType: 'image/png' };
  if (startsWith(0xff, 0xd8, 0xff)) return { type: 'image', mimeType: 'image/jpeg' };
  if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') return { type: 'image', mimeType: 'image/gif' };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return { type: 'image', mimeType: 'image/webp' };

  const boxType = ascii(4, 4);
  if (boxType === 'ftyp') {
    const brand = ascii(8, 4);
    if (brand === 'avif' || brand === 'avis') return { type: 'image', mimeType: 'image/avif' };
    // iPhone photos. Most browsers cannot show them, so they are not accepted as media.
    if (['heic', 'heix', 'hevc', 'mif1', 'msf1'].includes(brand)) return undefined;
    return { type: 'av' };
  }
  // Older QuickTime files have no ftyp box.
  if (['moov', 'mdat', 'wide', 'free', 'skip'].includes(boxType)) return { type: 'av' };

  if (['RIFF', 'RF64'].includes(ascii(0, 4)) && ascii(8, 4) === 'WAVE') return { type: 'av' };
  if (ascii(0, 4) === 'fLaC' || ascii(0, 4) === 'OggS' || ascii(0, 3) === 'ID3') return { type: 'av' };
  if (startsWith(0x1a, 0x45, 0xdf, 0xa3)) return { type: 'av' }; // WebM and Matroska
  // MP3 and AAC frames both begin with eleven or twelve set bits.
  if (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0) return { type: 'av' };
  return undefined;
}
