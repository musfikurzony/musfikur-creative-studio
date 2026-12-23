import type { Project } from '@/core/project/schema';
import type { EditTarget } from '@/core/timeline/edit';
import { clipEnd, timelineDuration } from '@/core/timeline/timeline';
import type { MixReport } from '@/services/audio/analyzeMix';
import type { MixSource } from '@/services/audio/MixRenderer';
import { requestAnalysis } from '@/services/audio/requestAnalysis';
import { mediaRepository } from '@/services/storage';

export interface MixPart {
  source: MixSource;
  range: { start: number; end: number };
}

const plainTrack = { muted: false, solo: false, volume: 0, pan: 0 };

/** The sound of the target before any mixing and effects, or the finished mix when nothing is selected. */
export function partOf(project: Project, target: EditTarget | undefined): MixPart {
  if (!target) return { source: project, range: { start: 0, end: timelineDuration(project) } };
  const clip = 'clipId' in target ? project.clips.find((c) => c.id === target.clipId) : undefined;
  const trackId = 'range' in target ? target.trackId : clip?.trackId;
  return {
    source: {
      tracks: project.tracks.filter((track) => track.id === trackId).map((track) => ({ ...track, ...plainTrack })),
      clips: clip ? [clip] : project.clips.filter((c) => c.trackId === trackId),
      effects: [],
    },
    range: 'range' in target ? target.range : { start: clip?.start ?? 0, end: clip ? clipEnd(clip) : 0 },
  };
}

/** Collects the files a part of the mix needs. */
export async function filesFor({ clips }: Pick<MixSource, 'clips'>): Promise<Map<string, Blob>> {
  const files = new Map<string, Blob>();
  for (const id of new Set(clips.map((clip) => clip.assetId))) {
    if (id === null) continue;
    const file = await mediaRepository.getFile(id);
    if (!file) throw new Error('A file is missing from this device. Replace it in Media first.');
    files.set(id, file);
  }
  return files;
}

export async function analyzePart(
  part: MixPart,
  sampleRate: number,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
  learnNoise = false,
): Promise<MixReport> {
  if (part.range.end <= part.range.start) throw new Error('There is no sound to analyze.');
  return requestAnalysis(
    {
      source: { tracks: part.source.tracks, clips: part.source.clips, effects: part.source.effects },
      files: await filesFor(part.source),
      range: part.range,
      sampleRate,
      learnNoise,
    },
    onProgress,
    signal,
  );
}
