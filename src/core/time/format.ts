import type { Micros } from './micros';

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

/** 1:02:03.456, without the hours when there are none. Rounds down, so a clock never runs ahead. */
export function formatTimecode(time: Micros, fractionDigits = 3): string {
  const milliseconds = Math.floor(Math.max(0, time) / 1000);
  const seconds = Math.floor(milliseconds / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const whole = hours ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}` : `${minutes}:${pad(seconds % 60)}`;
  return fractionDigits ? `${whole}.${pad(milliseconds % 1000, 3).slice(0, fractionDigits)}` : whole;
}
