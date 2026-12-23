/// <reference lib="webworker" />
import { NeedsPageDecoderError } from '../media/NeedsPageDecoderError';
import { MixReader, type SampleAnswer, type SampleRequest } from './sampleMix';

const reader = new MixReader();
const post = (answer: SampleAnswer, transfer: Transferable[] = []) => self.postMessage(answer, transfer);

self.onmessage = async ({ data }: MessageEvent<SampleRequest>) => {
  try {
    const samples = await reader.sample(data);
    post({ id: data.id, samples }, [samples.buffer]);
  } catch (error) {
    if (error instanceof NeedsPageDecoderError) post({ id: data.id, needsPage: true });
    else post({ id: data.id, message: error instanceof Error ? error.message : 'The sound can’t be read.' });
  }
};
