import { describe, expect, it } from 'vitest';
import { cleanMediaName, MAX_MEDIA_NAME_LENGTH } from './schema';
import { sniffMedia } from './sniff';

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((part) => (typeof part === 'string' ? Array.from(part, (c) => c.charCodeAt(0)) : part)));
const size = [0, 0, 0, 24];

describe('sniffMedia', () => {
  it.each([
    ['PNG', bytes([0x89], 'PNG\r\n', [0x1a, 0x0a]), 'image/png'],
    ['JPEG', bytes([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg'],
    ['GIF', bytes('GIF89a'), 'image/gif'],
    ['WebP', bytes('RIFF', size, 'WEBP'), 'image/webp'],
    ['AVIF', bytes(size, 'ftypavif'), 'image/avif'],
  ])('recognizes %s images', (_name, content, mimeType) => {
    expect(sniffMedia(content)).toEqual({ type: 'image', mimeType });
  });

  it.each([
    ['MP4', bytes(size, 'ftypisom')],
    ['MOV without ftyp', bytes(size, 'moov')],
    ['WAV', bytes('RIFF', size, 'WAVE')],
    ['FLAC', bytes('fLaC')],
    ['Ogg', bytes('OggS')],
    ['WebM', bytes([0x1a, 0x45, 0xdf, 0xa3])],
    ['MP3 with tags', bytes('ID3')],
    ['MP3 without tags', bytes([0xff, 0xfb, 0x90, 0x00])],
  ])('recognizes %s', (_name, content) => {
    expect(sniffMedia(content)).toEqual({ type: 'av' });
  });

  it.each([
    ['nothing', bytes()],
    ['text', bytes('hello world, this is text')],
    ['a program', bytes('MZ', [0x90, 0])],
    ['SVG, which can contain scripts', bytes('<svg xmlns="http://www.w3.org/2000/svg">')],
    ['HTML', bytes('<!doctype html>')],
    ['PDF', bytes('%PDF-1.7')],
    ['HEIC', bytes(size, 'ftypheic')],
  ])('refuses %s', (_name, content) => {
    expect(sniffMedia(content)).toBeUndefined();
  });
});

describe('cleanMediaName', () => {
  it('removes control and direction-changing characters', () => {
    expect(cleanMediaName('song\u202egpj.\u0000 mp3')).toBe('songgpj. mp3');
  });
  it('always returns a usable name', () => {
    expect(cleanMediaName('  ')).toBe('Unnamed file');
    expect(cleanMediaName('x'.repeat(500))).toHaveLength(MAX_MEDIA_NAME_LENGTH);
  });
});
