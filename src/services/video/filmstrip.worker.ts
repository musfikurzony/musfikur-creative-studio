/// <reference lib="webworker" />
import { BlobSource, CanvasSink, Input } from 'mediabunny';
import { MEDIA_FORMATS } from '../media/formats';
import type { FilmstripRequest, FilmstripResponse, Tile } from './filmstripProtocol';

/** Twice the height on screen, for sharp displays. */
const TILE_HEIGHT = 96;

const files = new Map<string, Blob>();
let wanted: Tile[] = [];
let working = false;

const post = (message: FilmstripResponse, transfer: Transferable[] = []) => self.postMessage(message, transfer);

self.onmessage = ({ data }: MessageEvent<FilmstripRequest>) => {
  if (data.type === 'open') files.set(data.assetId, data.file);
  else if (data.type === 'close') files.delete(data.assetId);
  else {
    // Replaces the old list: pictures that scrolled out of view are not made at all.
    wanted = data.tiles;
    if (!working) void work();
  }
};

async function work() {
  working = true;
  for (let next = wanted[0]; next; next = wanted[0]) {
    const { assetId } = next;
    try {
      await makeTiles(assetId);
    } catch (error) {
      console.warn('No pictures for the timeline', error);
      wanted = wanted.filter((tile) => tile.assetId !== assetId);
      post({ type: 'failed', assetId });
    }
  }
  working = false;
}

/** Makes the tiles of one file for as long as they come in order, which lets the decoder run through it once. */
async function makeTiles(assetId: string) {
  const file = files.get(assetId);
  if (!file) throw new Error('The file was not opened.');
  const input = new Input({ source: new BlobSource(file), formats: MEDIA_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new Error('The video can’t be decoded here.');
    const first = await track.getFirstTimestamp();
    const asked: number[] = [];
    const take = function* () {
      for (let last = -1; ; ) {
        const tile = wanted[0];
        if (tile?.assetId !== assetId || tile.time < last) return;
        wanted = wanted.slice(1);
        last = tile.time;
        asked.push(tile.time);
        yield Math.max(first, tile.time / 1e6 + 0.001);
      }
    };
    const sink = new CanvasSink(track, { height: TILE_HEIGHT, fit: 'contain', poolSize: 1 });
    for await (const wrapped of sink.canvasesAtTimestamps(take())) {
      const time = asked.shift() as number;
      if (!wrapped) continue;
      const bitmap = await createImageBitmap(wrapped.canvas);
      post({ type: 'tile', assetId, time, bitmap }, [bitmap]);
    }
  } finally {
    input.dispose();
  }
}
