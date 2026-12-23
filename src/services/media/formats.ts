import { ADTS, FLAC, MATROSKA, MP3, MP4, OGG, QTFF, WAVE, WEBM } from 'mediabunny';

/** Named one by one: "all formats" would include HLS playlists, which can point to other files and sites. */
export const MEDIA_FORMATS = [MP4, QTFF, WEBM, MATROSKA, WAVE, MP3, FLAC, OGG, ADTS];
