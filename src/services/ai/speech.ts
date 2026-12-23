import { env, pipeline, Tensor, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import type { Word } from '@/core/ai/captions';
import { loadModel } from './modelFiles';
import { ort } from './runtime';

/** The rate the model was made for. */
export const SPEECH_RATE = 16_000;

export interface Listener {
  /** At most 30 seconds of sound. */
  hear(sound: Float32Array, language: string, translate: boolean): Promise<Word[]>;
  /** The code of the language that is most likely spoken, such as "en". */
  detect(sound: Float32Array): Promise<string>;
}

interface LanguageModel {
  generation_config: { lang_to_id: Record<string, number>; decoder_start_token_id: number };
  (inputs: Record<string, Tensor>): Promise<{ logits: Tensor }>;
}

export async function openSpeech(onProgress: (fraction: number) => void): Promise<Listener> {
  const files = await loadModel('whisper-base', onProgress);
  const wasm = env.backends.onnx.wasm;
  if (wasm) Object.assign(wasm, { wasmPaths: ort.env.wasm.wasmPaths, numThreads: ort.env.wasm.numThreads });
  env.allowLocalModels = false;
  env.useBrowserCache = false;
  env.useWasmCache = false;
  env.useCustomCache = true;
  // Nothing is ever fetched by the library itself.
  env.customCache = {
    match: async (request: string) => {
      const file = [...files].find(([path]) => request.endsWith(`/${path}`))?.[1];
      return file ? new Response(file, { headers: { 'content-length': String(file.size) } }) : new Response(null, { status: 404 });
    },
    put: async () => undefined,
  };
  const listen = (await pipeline('automatic-speech-recognition', 'whisper-base', { dtype: 'q8', device: 'wasm' })) as AutomaticSpeechRecognitionPipeline;

  return {
    async hear(sound, language, translate) {
      const result = await listen(sound, { language, task: translate ? 'translate' : 'transcribe', return_timestamps: 'word' });
      const { chunks = [] } = (Array.isArray(result) ? (result[0] ?? {}) : result) as { chunks?: { text: string; timestamp: [number, number | null] }[] };
      return chunks.map(({ text, timestamp: [start, end] }) => ({ text, start, end: end ?? start + 0.3 }));
    },
    async detect(sound) {
      const model = listen.model as unknown as LanguageModel;
      const { lang_to_id: languages, decoder_start_token_id: begin } = model.generation_config;
      const inputs = (await (listen.processor as unknown as (sound: Float32Array) => Promise<Record<string, Tensor>>)(sound)) as Record<string, Tensor>;
      const { logits } = await model({ ...inputs, decoder_input_ids: new Tensor('int64', BigInt64Array.of(BigInt(begin)), [1, 1]) });
      const scores = logits.data as Float32Array;
      const [best] = Object.entries(languages).reduce((a, b) => ((scores[b[1]] ?? -Infinity) > (scores[a[1]] ?? -Infinity) ? b : a));
      return best.slice(2, -2);
    },
  };
}
