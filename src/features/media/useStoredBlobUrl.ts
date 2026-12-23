import { useEffect, useState } from 'react';

/** Loads a stored file and gives it a temporary address, released when the component goes away. */
export function useStoredBlobUrl(id: string, load: (id: string) => Promise<Blob | undefined>) {
  const [state, setState] = useState<{ id: string; url?: string; failed?: boolean }>({ id });

  useEffect(() => {
    let active = true;
    let url: string | undefined;
    load(id).then(
      (blob) => {
        if (!active) return;
        url = blob && URL.createObjectURL(blob);
        setState(url ? { id, url } : { id, failed: true });
      },
      () => active && setState({ id, failed: true }),
    );
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, load]);

  return state.id === id ? state : { id };
}
