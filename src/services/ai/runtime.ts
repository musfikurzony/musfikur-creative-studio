import * as ort from 'onnxruntime-web/wasm';
import scriptUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

// Served from this site. By default they would come from somewhere else.
ort.env.wasm.wasmPaths = { mjs: new URL(scriptUrl, self.location.origin).href, wasm: new URL(wasmUrl, self.location.origin).href };
// Leaves room for the page itself. Browsers only allow more than one with the headers in public/_headers.
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency - 1)) : 1;

export { ort };
