import { useMemo } from 'react';
import { useStore } from '../store/useStore';

/**
 * Sugerencia de bienestar a partir de los datos que llegan de Atajos de Apple.
 * Sin datos reales (healthData.syncedAt vacío) no se sugiere nada.
 */
export function useHealth() {
  const healthData = useStore((s) => s.healthData);

  const trend = useMemo(() => {
    if (!healthData?.syncedAt) return null;
    const { steps = 0, hrv } = healthData;

    if (Number.isFinite(hrv) && hrv < 45) {
      return {
        type: 'stress',
        title: 'Tu cuerpo pide una pausa',
        desc: 'Tu variabilidad cardiaca está baja hoy. Un minuto de respiración ayuda.',
        actionLabel: 'Respirar',
        view: 'zen',
      };
    }
    if (steps > 10000) {
      return {
        type: 'exhaustion',
        title: 'Caminaste mucho hoy',
        desc: `Llevas ${steps.toLocaleString('es-MX')} pasos. Date un momento para recargar.`,
        actionLabel: 'Respirar',
        view: 'zen',
      };
    }
    return null;
  }, [healthData]);

  return { healthData, trend, hasData: !!healthData?.syncedAt };
}
