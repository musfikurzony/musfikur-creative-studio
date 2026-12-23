import type { FilmstripRequest, FilmstripResponse, Tile } from './filmstripProtocol';

/** About 25 MB. The oldest ones go first. */
const MAX_TILES = 400;

interface Viewer {
  tiles: Tile[];
  onChange(): void;
}

const keyOf = ({ assetId, time }: Tile) => `${assetId} ${time}`;

/** The small pictures on video clips. They are made in a worker, only for what is on screen, and kept for a while. */
export class Filmstrip {
  private worker: Worker | undefined;
  private readonly getFile: (assetId: string) => Promise<Blob | undefined>;
  private readonly tiles = new Map<string, ImageBitmap>();
  private readonly viewers = new Map<symbol, Viewer>();
  private readonly opened = new Map<string, 'opening' | 'open' | 'failed'>();
  private asked = '';

  constructor(getFile: (assetId: string) => Promise<Blob | undefined>) {
    this.getFile = getFile;
  }

  get(tile: Tile): ImageBitmap | undefined {
    const key = keyOf(tile);
    const bitmap = this.tiles.get(key);
    if (bitmap) {
      // Moves it to the end, so the ones in use are thrown away last.
      this.tiles.delete(key);
      this.tiles.set(key, bitmap);
    }
    return bitmap;
  }

  /** Says which tiles a clip needs now. `onChange` runs when one of them is ready. */
  watch(viewer: symbol, tiles: Tile[], onChange: () => void): void {
    this.viewers.set(viewer, { tiles, onChange });
    this.ask();
  }

  unwatch(viewer: symbol): void {
    this.viewers.delete(viewer);
    this.ask();
  }

  clear(): void {
    this.worker?.terminate();
    this.worker = undefined;
    for (const bitmap of this.tiles.values()) bitmap.close();
    this.tiles.clear();
    this.opened.clear();
    this.asked = '';
  }

  private ask() {
    const missing = new Map<string, Tile>();
    for (const { tiles } of this.viewers.values()) {
      for (const tile of tiles) if (!this.tiles.has(keyOf(tile))) missing.set(keyOf(tile), tile);
    }
    for (const { assetId } of missing.values()) if (!this.opened.has(assetId)) void this.open(assetId);
    const tiles = [...missing.values()]
      .filter(({ assetId }) => this.opened.get(assetId) === 'open')
      .sort((a, b) => (a.assetId === b.assetId ? a.time - b.time : a.assetId < b.assetId ? -1 : 1));
    const asked = tiles.map(keyOf).join();
    if (asked === this.asked) return;
    this.asked = asked;
    this.post({ type: 'want', tiles });
  }

  private async open(assetId: string) {
    this.opened.set(assetId, 'opening');
    const file = await this.getFile(assetId).catch(() => undefined);
    // Cleared in the meantime.
    if (this.opened.get(assetId) !== 'opening') return;
    this.opened.set(assetId, file ? 'open' : 'failed');
    if (!file) return;
    this.post({ type: 'open', assetId, file });
    this.ask();
  }

  private post(message: FilmstripRequest) {
    if (!this.worker) {
      this.worker = new Worker(new URL('./filmstrip.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }: MessageEvent<FilmstripResponse>) => this.receive(data);
      // Clips are fully usable without pictures on them.
      this.worker.onerror = (event) => event.preventDefault();
    }
    this.worker.postMessage(message);
  }

  private receive(message: FilmstripResponse) {
    const { assetId } = message;
    if (message.type === 'failed') {
      this.opened.set(assetId, 'failed');
      return;
    }
    this.tiles.get(keyOf(message))?.close();
    this.tiles.set(keyOf(message), message.bitmap);
    for (const [key, bitmap] of this.tiles) {
      if (this.tiles.size <= MAX_TILES) break;
      this.tiles.delete(key);
      bitmap.close();
    }
    for (const { tiles, onChange } of this.viewers.values()) if (tiles.some((tile) => tile.assetId === assetId)) onChange();
  }
}
