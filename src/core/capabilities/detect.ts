export interface Capability {
  label: string;
  neededFor: string;
  supported: boolean;
}

function hasWebGl2(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    // Browsers limit how many contexts can be alive, so hand this one straight back.
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

/** Checks that an API exists. Whether a specific codec works is a separate question for the media phases. */
export function detectCapabilities(): Capability[] {
  return [
    { label: 'IndexedDB', neededFor: 'Saving projects', supported: 'indexedDB' in globalThis },
    { label: 'Web Audio', neededFor: 'Playback and mixing', supported: 'AudioContext' in globalThis },
    { label: 'AudioWorklet', neededFor: 'Audio effects', supported: 'AudioWorkletNode' in globalThis },
    { label: 'Microphone access', neededFor: 'Recording', supported: Boolean(globalThis.navigator?.mediaDevices) },
    { label: 'WebCodecs video', neededFor: 'Video export', supported: 'VideoEncoder' in globalThis },
    { label: 'WebCodecs audio', neededFor: 'Audio encoding', supported: 'AudioEncoder' in globalThis },
    { label: 'WebGL 2', neededFor: 'Video effects, visualizers', supported: hasWebGl2() },
    { label: 'Web Workers', neededFor: 'Background processing', supported: 'Worker' in globalThis },
  ];
}
