import { SoundAnalyzer, type SoundAnalysis } from '@/core/audio/analysis';
import { NoiseProfiler } from '@/core/dsp/effects/noiseReduction';
import { renderMix, type MixSource } from './MixRenderer';
import { openAudio } from './openAudio';

export interface MixJob {
  source: MixSource;
  /** Only the files the source uses. */
  files: Map<string, Blob>;
  range: { start: number; end: number };
  sampleRate: number;
  /** Also learn the sound as noise, for noise reduction. */
  learnNoise: boolean;
}

export interface MixReport {
  analysis: SoundAnalysis;
  /** Undefined when not asked for, or when the sound is too short to learn from. */
  noiseProfile: string | undefined;
}

export const openFrom = (files: ReadonlyMap<string, Blob>) => async (assetId: string) => {
  const file = files.get(assetId);
  if (!file) throw new Error('A file is missing from this device.');
  return openAudio(file);
};

export async function analyzeMix({ source, files, range, sampleRate, learnNoise }: MixJob, onProgress: (fraction: number) => void): Promise<MixReport> {
  const total = Math.round(((range.end - range.start) / 1e6) * sampleRate);
  const analyzer = new SoundAnalyzer(sampleRate, total);
  const profiler = learnNoise ? new NoiseProfiler(sampleRate) : undefined;
  let frames = 0;
  let reported = 0;
  for await (const [left, right] of renderMix(source, range, sampleRate, openFrom(files))) {
    analyzer.add(left, right);
    profiler?.add(left, right);
    frames += left.length;
    const fraction = frames / total;
    if (fraction - reported >= 0.02) onProgress((reported = fraction));
  }
  return { analysis: analyzer.finish(), noiseProfile: profiler?.finish() };
}
