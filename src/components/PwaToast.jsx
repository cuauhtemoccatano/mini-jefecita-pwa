import React, { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { X } from 'lucide-react';

/**
 * PwaToast (v4.0.0) - React Edition
 * Notificación premium de actualización y modo offline con integración de changelog dinámico.
 */
export default function PwaToast() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegistered(r) {
      
      if (r) {
        // Forzar chequeo cada hora
        setInterval(() => {
          r.update();
        }, 60 * 60 * 1000);

        // Forzar chequeo al volver a la app (Safari / Mobile Fix)
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            r.update();
          }
        });
      }
    },
    onRegisterError(error) {
      console.error('❌ MQA: Fallo en el Guardián PWA:', error);
    },
  });

  const [changelog, setChangelog] = useState(null);
  const [justUpdated, setJustUpdated] = useState(false);

  // Con registerType 'autoUpdate' el SW nuevo se activa y recarga solo, así que
  // "needRefresh" casi nunca llega. Las novedades se muestran una vez, después
  // de recargar con una versión distinta a la última vista.
  useEffect(() => {
    const current = __APP_VERSION__;
    const seen = localStorage.getItem('mqa_changelog_seen');
    localStorage.setItem('mqa_changelog_seen', current);
    if (!seen || seen === current) return;

    fetch('/changelog.json', { cache: 'no-store' })
      .then(res => res.json())
      .then(data => { setChangelog({ ...data, version: current }); setJustUpdated(true); })
      .catch(err => console.warn('⚠️ MQA: No se pudo cargar el historial de cambios.', err));
  }, []);

  useEffect(() => {
    if (needRefresh && !changelog) {
      fetch('/changelog.json', { cache: 'no-store' })
        .then(res => res.json())
        .then(data => setChangelog(data))
        .catch(err => console.warn('⚠️ MQA: No se pudo cargar el historial de cambios.', err));
    }
  }, [needRefresh]);

  // Cerrar el toast manualmente
  const close = () => {
    setOfflineReady(false);
    setNeedRefresh(false);
    setJustUpdated(false);
  };

  // Ocultar automáticamente si es solo aviso de offline tras 5s
  useEffect(() => {
    if (offlineReady && !needRefresh && !justUpdated) {
      const timer = setTimeout(() => setOfflineReady(false), 5000);
      return () => clearTimeout(timer);
    }
  }, [offlineReady, needRefresh, justUpdated]);

  if (!offlineReady && !needRefresh && !justUpdated) return null;
  const showNotes = (needRefresh || justUpdated) && changelog;

  return (
    <div
      className="enter fixed inset-x-3 z-30 md:left-auto md:right-6 md:w-[380px]"
      style={{ bottom: 'calc(var(--safe-bottom) + var(--tabbar-h) + 12px)' }}
      role="status"
    >
      <div className="rounded-[22px] bg-high p-4 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.7)]">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1 pt-1">
            <p className="text-[16px] font-semibold">
              {needRefresh ? 'Hay una versión nueva' : justUpdated ? `Se actualizó a la versión ${__APP_VERSION__}` : 'Lista para usarse sin internet'}
            </p>
          </div>
          <button onClick={close} className="icon-btn -m-1" aria-label="Cerrar aviso">
            <X size={20} />
          </button>
        </div>

        {showNotes && changelog.notes?.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {changelog.notes.map((note, i) => (
              <li key={i} className="flex gap-2 text-[14px] leading-snug text-fg-2">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        )}

        {needRefresh && (
          <div className="mt-4 flex gap-2">
            <button onClick={() => updateServiceWorker(true)} className="btn-primary !min-h-11 flex-1">Actualizar</button>
            <button onClick={close} className="btn-quiet flex-1">Más tarde</button>
          </div>
        )}
      </div>
    </div>
  );
}
