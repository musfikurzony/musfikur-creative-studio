export interface Tile {
  assetId: string;
  /** Moment of the file, in microseconds. */
  time: number;
}

export type FilmstripRequest = { type: 'open'; assetId: string; file: Blob } | { type: 'close'; assetId: string } | { type: 'want'; tiles: Tile[] };

export type FilmstripResponse = { type: 'tile'; assetId: string; time: number; bitmap: ImageBitmap } | { type: 'failed'; assetId: string };
