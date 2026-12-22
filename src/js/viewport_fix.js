/**
 * iOS (PWA instalada): el área de la página es más baja que la pantalla y deja una
 * franja vacía abajo (WebKit bug 313800: visualViewport ~60 px más bajo que screen
 * con status bar black-translucent). Ni 100dvh ni position:fixed la cubren.
 *
 * Solución: en modo app de iOS, la altura del marco es la de la pantalla en la
 * orientación actual; en cualquier otro caso queda 100dvh (ver --app-h en main.css).
 */
export function frameHeight({ standalone, ios, innerHeight, screenW, screenH, portrait }) {
  if (!standalone || !ios) return null;
  const screenSide = portrait ? Math.max(screenW, screenH) : Math.min(screenW, screenH);
  // Sólo se corrige si falta poco (la franja del bug), no si el teclado está abierto
  const gap = screenSide - innerHeight;
  return gap > 0 && gap < 120 ? screenSide : null;
}

export function installViewportFix() {
  if (typeof window === 'undefined') return;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  const standalone = navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
  const apply = () => {
    const h = frameHeight({
      standalone, ios,
      innerHeight: window.innerHeight,
      screenW: screen.width, screenH: screen.height,
      portrait: window.matchMedia('(orientation: portrait)').matches,
    });
    if (h) document.documentElement.style.setProperty('--app-h', `${h}px`);
    else document.documentElement.style.removeProperty('--app-h');
  };
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', () => setTimeout(apply, 300));
}
