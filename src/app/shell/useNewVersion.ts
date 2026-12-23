import { useEffect, useState } from 'react';
import { APP_VERSION } from '../version';

async function onlineVersion(): Promise<string | undefined> {
  try {
    const response = await fetch('/version.json', { cache: 'no-store' });
    const { version } = (await response.json()) as { version?: unknown };
    return typeof version === 'string' && /^\d+\.\d+\.\d+$/.test(version) ? version : undefined;
  } catch {
    // Offline, or not built yet. The app works all the same.
    return undefined;
  }
}

/** The version that is online, if it is another one than this. Looks again when the user comes back to the tab. */
export function useNewVersion(): string | undefined {
  const [online, setOnline] = useState<string>();
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === 'visible') void onlineVersion().then(setOnline);
    };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  return online !== undefined && online !== APP_VERSION ? online : undefined;
}
