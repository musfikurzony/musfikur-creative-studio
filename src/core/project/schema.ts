import * as z from 'zod';
import { EXPORT_FORMAT_IDS } from '../audio/exportFormats';
import { lookSchema } from '../color/look';
import { textSchema } from '../text/text';
import type { Micros } from '../time/micros';
import { EASINGS, KEY_PROPERTIES } from '../timeline/keys';
import { ENTRANCE_IDS, TRANSITION_IDS } from '../timeline/motion';
import { VIDEO_CONTAINERS, VIDEO_QUALITIES } from '../video/exportSettings';
import { visualSchema } from '../visualizer/settings';

// The site's security policy forbids eval, which zod otherwise tries to use for speed.
z.config({ jitless: true });

/**
 * The shared project format, version 10. This file is the single source of truth:
 * TypeScript types are derived from it and stored data is checked against it.
 *
 * Changing the shape of a saved project means raising CURRENT_SCHEMA_VERSION and
 * adding a step in migrations.ts, so that existing projects keep opening.
 *
 * Projects only reference media. The files themselves are stored separately and never modified.
 */
export const CURRENT_SCHEMA_VERSION = 10;

export const MIN_CANVAS = 16;
export const MAX_CANVAS = 7680;
export const MAX_NAME_LENGTH = 80;

const id = z.string().min(1);
const time = z.int().transform((value) => value as Micros);
const positiveTime = z.int().nonnegative().transform((value) => value as Micros);

/** Even numbers only: common video codecs cannot encode odd dimensions. */
const canvasSide = z.int().min(MIN_CANVAS).max(MAX_CANVAS).multipleOf(2);

export const projectNameSchema = z
  .string()
  .transform((name) => name.replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(1).max(MAX_NAME_LENGTH));

export const projectSettingsSchema = z.object({
  canvas: z.object({ width: canvasSide, height: canvasSide }),
  frameRate: z.object({ num: z.int().positive(), den: z.int().positive() }),
  sampleRate: z.int().min(8_000).max(192_000),
});

const assetSchema = z.object({
  id,
  kind: z.enum(['audio', 'video', 'image']),
  name: z.string(),
  mimeType: z.string(),
  sizeBytes: z.int().nonnegative(),
  duration: positiveTime.nullable(),
});

const trackSchema = z.object({
  id,
  kind: z.enum(['audio', 'video', 'text']),
  name: z.string(),
  muted: z.boolean(),
  solo: z.boolean(),
  locked: z.boolean(),
  /** Leaves out the picture of a video track. Its sound has `muted`. */
  hidden: z.boolean(),
  /** In decibels. The lowest value is silence. */
  volume: z.number().min(-60).max(12),
  /** -1 is left, 1 is right. */
  pan: z.number().min(-1).max(1),
});

const cropped = z.number().min(0).max(1);

/** How a picture is placed on the canvas. Audio clips have it too, unused, so that every clip has the same shape. */
const placementSchema = z.object({
  /** Whether the picture fits inside the canvas, fills it completely, or keeps its own size in pixels. */
  fit: z.enum(['contain', 'cover', 'original']),
  /** How much is cut off each side, as a part of the picture's size. */
  crop: z.object({ left: cropped, top: cropped, right: cropped, bottom: cropped }),
  /** Distance of the middle from the middle of the canvas, as a part of the canvas size. */
  x: z.number().min(-5).max(5),
  y: z.number().min(-5).max(5),
  /** On top of `fit`. */
  scale: z.number().min(0.05).max(10),
  /** Quarter turns clockwise. The picture is fitted after these. */
  turns: z.int().min(0).max(3),
  /** Further turning, in degrees clockwise. */
  angle: z.number().min(-180).max(180),
  flipX: z.boolean(),
  flipY: z.boolean(),
  opacity: z.number().min(0).max(1),
});

const entranceSchema = z.object({ type: z.enum(ENTRANCE_IDS), duration: positiveTime });

const clipSchema = z.object({
  id,
  trackId: id,
  /** Null for clips without a media file, such as text and visualizers. */
  assetId: id.nullable(),
  start: positiveTime,
  duration: positiveTime,
  /** Where in the source media the clip begins. Trimming changes this, never the file. */
  sourceStart: positiveTime,
  fadeIn: positiveTime,
  fadeOut: positiveTime,
  /** Plays the same part of the source backwards. */
  reversed: z.boolean(),
  /** One picture for the whole clip: an image, or a single frame of a video. It has no sound and can be any length. */
  still: z.boolean(),
  /** Leaves out the sound of this clip. */
  muted: z.boolean(),
  /** In decibels. */
  gain: z.number().min(-60).max(36),
  /** 2 plays twice as fast. The part of the file that is used is as long as duration times speed. */
  speed: z.number().min(0.25).max(4),
  /** Whether a change of speed leaves the pitch alone. */
  keepPitch: z.boolean(),
  /** In semitones, on top of what the speed does. */
  pitch: z.number().min(-24).max(24),
  picture: placementSchema,
  look: lookSchema,
  /** For clips on a text track. */
  text: textSchema.nullable(),
  /** For clips on a video track that are drawn from the sound of the project. */
  visual: visualSchema.nullable(),
  /** Values that change over time. They take the place of the fixed ones. In order of time. */
  keys: z.array(z.object({ property: z.enum(KEY_PROPERTIES), time, value: z.number(), easing: z.enum(EASINGS) })),
  /** How it replaces the clip before it, where the two overlap. */
  transition: z.enum(TRANSITION_IDS),
  /** How it appears and disappears where it does not overlap another clip. */
  enter: entranceSchema,
  leave: entranceSchema,
});

const paramValue = z.union([z.number(), z.string(), z.boolean()]);

const effectSchema = z.object({
  id,
  /** The track the effect applies to, or 'master' for the whole mix. Array order is processing order. */
  targetId: id,
  type: z.string(),
  enabled: z.boolean(),
  params: z.record(z.string(), paramValue),
});

/** A color look read from a .cube file. */
const lutSchema = z.object({ id, name: z.string(), size: z.int().min(2).max(33), /** Three bytes for each color, as base64. */ data: z.string() });

const markerSchema = z.object({ id, time: positiveTime, label: z.string() });

const exportSettingsSchema = z.object({
  /** For video. */
  container: z.enum(VIDEO_CONTAINERS),
  /** Null means "same as the project canvas". */
  resolution: z.object({ width: canvasSide, height: canvasSide }).nullable(),
  quality: z.enum(VIDEO_QUALITIES),
  audio: z.object({
    format: z.enum(EXPORT_FORMAT_IDS),
    quality: z.int().positive(),
    channels: z.literal([1, 2]),
    normalize: z.boolean(),
    artist: z.string().max(200),
  }),
});

export const projectSchema = z.object({
  schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
  id,
  name: projectNameSchema,
  /** Goes up by one on every save. */
  revision: z.int().nonnegative(),
  createdAt: z.int(),
  updatedAt: z.int(),
  settings: projectSettingsSchema,
  /** Array order is stacking order. */
  tracks: z.array(trackSchema),
  assets: z.array(assetSchema),
  clips: z.array(clipSchema),
  effects: z.array(effectSchema),
  luts: z.array(lutSchema),
  markers: z.array(markerSchema),
  exportSettings: exportSettingsSchema,
});

export type Project = z.infer<typeof projectSchema>;
export type ExportSettings = z.infer<typeof exportSettingsSchema>;
export type ProjectSettings = z.infer<typeof projectSettingsSchema>;

/** The part of a project that lists need. Keeps clip data out of the library screen. */
export type ProjectSummary = Pick<Project, 'id' | 'name' | 'createdAt' | 'updatedAt' | 'settings'> & {
  assetIds: string[];
};

export const toSummary = ({ id, name, createdAt, updatedAt, settings, assets }: Project): ProjectSummary => ({
  id,
  name,
  createdAt,
  updatedAt,
  settings,
  assetIds: assets.map((asset) => asset.id),
});
