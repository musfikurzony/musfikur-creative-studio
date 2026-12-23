import { MIN_VOLUME } from '@/core/timeline/mix';

export const formatVolume = (volume: number): string => (volume <= MIN_VOLUME ? 'Silent' : `${volume > 0 ? '+' : ''}${volume.toFixed(1)} dB`);

export const formatPan = (pan: number): string => (pan === 0 ? 'Centre' : `${Math.round(Math.abs(pan) * 100)}% ${pan < 0 ? 'left' : 'right'}`);
