// @vitest-environment node
import { expect, it } from 'vitest';
import { BlobWriter } from './BlobWriter';

it('appends, corrects earlier parts and fills gaps', async () => {
  const writer = new BlobWriter();
  const output = writer.stream.getWriter();
  const write = (position: number, ...data: number[]) => output.write({ type: 'write', position, data: new Uint8Array(data) });
  await write(0, 1, 2, 3);
  await write(3, 4, 5);
  await write(1, 9);
  await write(4, 6, 7);
  await write(8, 8);
  const file = writer.toBlob('audio/wav');
  expect(file.type).toBe('audio/wav');
  expect([...new Uint8Array(await new Response(file).arrayBuffer())]).toEqual([1, 9, 3, 4, 6, 7, 0, 0, 8]);
});
