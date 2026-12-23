import workletUrl from './audio.worklet.ts?worker&url';

const loaded = new WeakMap<BaseAudioContext, Promise<void>>();

/** Loads our audio processors into a context, once. */
export function loadWorklet(context: BaseAudioContext): Promise<void> {
  let promise = loaded.get(context);
  if (!promise) {
    promise = context.audioWorklet.addModule(workletUrl);
    loaded.set(context, promise);
    promise.catch(() => loaded.delete(context));
  }
  return promise;
}
