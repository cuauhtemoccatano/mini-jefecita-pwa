import React, { useEffect, useState } from 'react';
import { X, Check, ChevronDown } from 'lucide-react';
import { useStore } from '../js/store/useStore';
import { clearAppCaches } from '../js/cache_utils.js';
import { unlockVault, hasVaultKey } from '../js/crypto_engine.js';
import { syncProfile } from '../js/rag_engine.js';

// Campos que este panel puede editar. Nunca se reescribe chatHistory, etc.
const EDITABLE = ['name', 'jadeName', 'auraColor', 'auraPreset', 'brain'];
const pickEditable = (u) => Object.fromEntries(EDITABLE.map((k) => [k, u[k]]));

const AURAS = [
  { id: 'jade', color: '#00C4B4', title: 'Jade' },
  { id: 'sapphire', color: '#4FC3F7', title: 'Zafiro' },
  { id: 'amethyst', color: '#9575CD', title: 'Amatista' },
  { id: 'rose', color: '#F48FB1', title: 'Rosa' },
  { id: 'gold', color: '#FFB300', title: 'Oro' },
  { id: 'amber', color: '#FF8A50', title: 'Ámbar' },
];

const BRAINS = [
  { id: 'AUTO', label: 'Automática', hint: 'Elige el mejor modelo para este dispositivo. Recomendado.' },
  { id: 'ULTRA', label: 'Más capaz · Llama 3.2 1B', hint: 'Mejores respuestas. Para Mac y iPad.' },
  { id: 'PRO', label: 'Más ligera · Qwen 2.5 0.5B', hint: 'Carga más rápido y usa menos memoria. Para iPhone.' },
];

function Section({ title, children, note }) {
  return (
    <section className="mt-7 first:mt-2">
      <h3 className="mb-2 px-1 text-[15px] font-semibold text-fg-2">{title}</h3>
      {children}
      {note && <p className="mt-2 px-1 text-[13px] text-fg-3">{note}</p>}
    </section>
  );
}

export default function SettingsModal({ isOpen, onClose }) {
  const userData = useStore((s) => s.userData);
  const setUserData = useStore((s) => s.setUserData);
  const reloadAI = useStore((s) => s.reloadAI);
  const aiState = useStore((s) => s.aiState);

  const [form, setForm] = useState(() => pickEditable(userData));
  const [vaultReady, setVaultReady] = useState(true);
  const [vaultKey, setVaultKey] = useState('');
  const [vaultMsg, setVaultMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const current = pickEditable(useStore.getState().userData);
    if (!BRAINS.some((b) => b.id === current.brain)) current.brain = 'AUTO';
    setForm(current);
    setVaultKey('');
    setVaultMsg('');
    hasVaultKey().then(setVaultReady);
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  if (!isOpen) return null;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const save = () => {
    const brainChanged = form.brain !== userData.brain;
    setUserData({ ...form, name: form.name.trim() || userData.name, jadeName: form.jadeName.trim() || userData.jadeName });
    syncProfile();
    onClose();
    if (brainChanged && (aiState.isReady || aiState.error)) reloadAI();
  };

  const activateVault = async () => {
    if (vaultKey.length < 4) { setVaultMsg('Necesita al menos 4 caracteres.'); return; }
    await unlockVault(vaultKey);
    await syncProfile();
    setVaultKey('');
    setVaultReady(true);
    setVaultMsg('Listo. Tu llave está activa en este dispositivo.');
  };

  const repair = async () => {
    if (!window.confirm('¿Reparar la app? Se borra lo que la app tiene guardado para funcionar sin internet y se vuelve a abrir. Tus datos y la IA descargada se conservan.')) return;
    try {
      if ('serviceWorker' in navigator) {
        for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
      }
      await clearAppCaches();
      sessionStorage.clear();
      window.location.href = `${window.location.origin}?v=${Date.now()}`;
    } catch (err) {
      console.error('Reparar la app:', err);
      window.location.reload();
    }
  };

  const brain = BRAINS.find((b) => b.id === form.brain) || BRAINS[0];

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center md:items-center md:p-6" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <button className="sheet-backdrop enter absolute inset-0" aria-label="Cerrar ajustes" onClick={onClose} />
      <div className="sheet enter relative flex max-h-[92dvh] w-full max-w-[520px] flex-col">
        <header className="flex items-center justify-between px-5 pb-2 pt-4">
          <h2 id="settings-title" className="font-round text-[22px] font-bold">Ajustes</h2>
          <button className="icon-btn -mr-2" aria-label="Cerrar" onClick={onClose}><X size={22} /></button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
          <Section title="Nombres">
            <div className="group">
              <label className="row !min-h-[52px] !py-1">
                <span className="w-[120px] shrink-0 text-[16px]">Tu nombre</span>
                <input className="min-w-0 flex-1 bg-transparent py-3 text-right text-[16px] text-fg-2 outline-none focus:text-fg"
                  value={form.name} onChange={(e) => set({ name: e.target.value })} autoComplete="given-name" />
              </label>
              <label className="row !min-h-[52px] !py-1">
                <span className="w-[120px] shrink-0 text-[16px]">Nombre de tu IA</span>
                <input className="min-w-0 flex-1 bg-transparent py-3 text-right text-[16px] text-fg-2 outline-none focus:text-fg"
                  value={form.jadeName} onChange={(e) => set({ jadeName: e.target.value })} autoComplete="off" />
              </label>
            </div>
          </Section>

          <Section title="Color">
            <div className="grid grid-cols-7 gap-1" role="radiogroup" aria-label="Color de la app">
              {AURAS.map((a) => {
                const on = form.auraPreset === a.id;
                return (
                  <button key={a.id} role="radio" aria-checked={on} aria-label={a.title}
                    onClick={() => set({ auraPreset: a.id, auraColor: a.color })}
                    className="flex flex-col items-center gap-1.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full"
                      style={{ background: a.color, boxShadow: on ? '0 0 0 2px var(--ink), 0 0 0 4px var(--fg)' : 'none' }}>
                      {on && <Check size={18} strokeWidth={2.6} color="#000" />}
                    </span>
                    <span className={`text-[11px] ${on ? 'text-fg' : 'text-fg-3'}`}>{a.title}</span>
                  </button>
                );
              })}
              <label className="flex cursor-pointer flex-col items-center gap-1.5">
                <span className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full"
                  style={{ background: 'conic-gradient(#f87171, #fbbf24, #34d399, #60a5fa, #a78bfa, #f87171)',
                    boxShadow: form.auraPreset === 'custom' ? '0 0 0 2px var(--ink), 0 0 0 4px var(--fg)' : 'none' }}>
                  <input type="color" value={form.auraColor} aria-label="Elegir otro color"
                    onChange={(e) => set({ auraPreset: 'custom', auraColor: e.target.value })}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
                </span>
                <span className={`text-[11px] ${form.auraPreset === 'custom' ? 'text-fg' : 'text-fg-3'}`}>Otro</span>
              </label>
            </div>
          </Section>

          <Section title="Inteligencia" note={brain.hint}>
            <div className="relative">
              <select value={form.brain} onChange={(e) => set({ brain: e.target.value })}
                aria-label="Modelo de inteligencia" className="field appearance-none pr-12">
                {BRAINS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
              </select>
              <ChevronDown size={18} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-fg-3" />
            </div>
          </Section>

          {!vaultReady && (
            <Section title="Llave Maestra" note="Escríbela para cifrar tus datos y poder recuperarlos en otro dispositivo.">
              <div className="flex gap-2">
                <input type="password" value={vaultKey} onChange={(e) => setVaultKey(e.target.value)}
                  className="field flex-1" placeholder="Tu llave" aria-label="Llave Maestra" autoComplete="current-password" />
                <button onClick={activateVault} className="btn-quiet !min-h-[50px]">Activar</button>
              </div>
            </Section>
          )}
          {vaultMsg && <p className="mt-2 px-1 text-[14px] text-accent" role="status">{vaultMsg}</p>}

          <Section title="Si algo no funciona" note="Úsalo si la app no muestra los cambios más recientes.">
            <button className="btn-quiet w-full !min-h-[50px]" onClick={repair}>Reparar la app</button>
          </Section>

          <p className="mt-6 text-center text-[13px] text-fg-3">Mini Jefecita · versión {__APP_VERSION__}</p>
        </div>

        <footer className="border-t border-line px-5 py-3">
          <button onClick={save} className="btn-primary w-full">Guardar</button>
        </footer>
      </div>
    </div>
  );
}
