import { useEffect } from 'react';
import { useStore } from '../js/store/useStore';

const INK = { r: 14, g: 13, b: 18 };

const hexToRgb = (hex) => {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
  return m ? { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) } : { r: 0, g: 196, b: 180 };
};
const lum = ({ r, g, b }) => {
  const c = [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mixWhite = ({ r, g, b }, t) => ({ r: r + (255 - r) * t, g: g + (255 - g) * t, b: b + (255 - b) * t });
const toHex = ({ r, g, b }) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/**
 * Aura: aplica el color que eligió la persona a toda la app.
 * --primary es el color tal cual; --primary-text se aclara si hace falta para
 * leerse sobre el fondo (≥ 4.5:1); --primary-contrast es el texto sobre el color.
 */
export default function Aura() {
  const auraColor = useStore((s) => s.userData.auraColor);

  useEffect(() => {
    const rgb = hexToRgb(auraColor);
    let text = rgb;
    for (let t = 0.1; contrast(text, INK) < 4.5 && t <= 1; t += 0.1) text = mixWhite(rgb, t);
    const onPrimary = contrast(rgb, { r: 0, g: 0, b: 0 }) >= contrast(rgb, { r: 255, g: 255, b: 255 }) ? '#000000' : '#FFFFFF';

    const root = document.documentElement.style;
    root.setProperty('--primary', toHex(rgb));
    root.setProperty('--primary-text', toHex(text));
    root.setProperty('--primary-contrast', onPrimary);
  }, [auraColor]);

  return <div className="ambient" aria-hidden="true" />;
}
