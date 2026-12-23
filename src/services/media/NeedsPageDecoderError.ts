/** Thrown in a worker when only the page itself can decode a file. The work is then done there. */
export class NeedsPageDecoderError extends Error {}
