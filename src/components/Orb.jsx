import React from 'react';
import { useStore } from '../js/store/useStore';

/** Estado visual de la IA: carga, pensando, error o en reposo. */
export function useOrbState() {
  return useStore((s) => {
    const a = s.aiState;
    if (a.error) return 'error';
    if (a.isThinking || a.isGenerating) return 'thinking';
    if (!a.isReady) return 'loading';
    return 'idle';
  });
}

/**
 * Orb: la presencia de la compañera. Es la misma esfera del onboarding.
 * size en px; state: idle | loading | thinking | error | still
 */
export default function Orb({ size = 56, state, className = '', style }) {
  const live = useOrbState();
  return (
    <span
      aria-hidden="true"
      className={`orb ${className}`}
      data-state={state || live}
      style={{ '--orb-size': `${size}px`, ...style }}
    />
  );
}
