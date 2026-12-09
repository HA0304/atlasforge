'use client';
import { useEffect, useState } from 'react';

export interface Capabilities { loaded: boolean; cloudConfigured: boolean; aiConfigured: boolean }

/** Reads the existing /api/health capability flags once. Unknown until loaded; never throws. */
export function useCapabilities(): Capabilities {
  const [state, setState] = useState<Capabilities>({ loaded: false, cloudConfigured: false, aiConfigured: false });
  useEffect(() => {
    let cancelled = false;
    fetch('/api/health').then(r => r.json()).then((body: { capabilities?: { cloudConfigured?: boolean; aiConfigured?: boolean } }) => {
      if (!cancelled) setState({ loaded: true, cloudConfigured: !!body.capabilities?.cloudConfigured, aiConfigured: !!body.capabilities?.aiConfigured });
    }).catch(() => { if (!cancelled) setState({ loaded: true, cloudConfigured: false, aiConfigured: false }); });
    return () => { cancelled = true; };
  }, []);
  return state;
}
