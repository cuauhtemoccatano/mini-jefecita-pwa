import React, { useEffect, useRef, useState } from 'react';
import { X, Check, Trash2, Plus } from 'lucide-react';
import { useStore } from '../js/store/useStore';
import { clearAppCaches } from '../js/cache_utils.js';
import { unlockVault, hasVaultKey } from '../js/crypto_engine.js';
import { syncProfile, getDeviceId, isSupabaseConfigured } from '../js/rag_engine.js';
import { shortcutConfig } from '../js/phone_sync.js';
import { buildBackup, applyBackup, saveBackupFile, encryptBackup, decryptBackup, isEncryptedBackup } from '../js/backup.js';
import { MODELS, pickProfile, resolveChoice } from '../js/device_profile.js';
import { loadSpeeds, loadCrashed, effectiveDevice, AI_LOG_KEY } from '../js/store/useStore';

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

const NO_FACTS = [];
const fmtSize = (mb) => (mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : `${Math.round(mb / 10) * 10} MB`);

/** Opción de la lista de modelos (radio). */
function CopyField({ label, value }) {
  const [done, setDone] = useState(false);
  return (
    <div className="row !items-start !py-2">
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] text-fg-3">{label}</span>
        <span className="block break-all font-mono text-[12px] text-fg-2">{value}</span>
      </span>
      <button className="btn-quiet shrink-0 !min-h-[44px] !px-3 text-[14px]"
        onClick={async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* sin portapapeles */ } }}>
        {done ? 'Copiado' : 'Copiar'}
      </button>
    </div>
  );
}

/** Guía para el Atajo de iPhone que manda Salud y Calendario a la app. */
function PhoneSyncGuide() {
  const [open, setOpen] = useState(false);
  if (!isSupabaseConfigured()) return null;
  const cfg = shortcutConfig(getDeviceId());
  return (
    <Section title="Salud y calendario del iPhone"
      note="Tus datos viajan a tu Supabase, solo este dispositivo puede leerlos y se borran en cuanto la app los recoge.">
      <div className="group">
        <button className="row" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <span className="flex-1 text-left text-[16px] text-fg">{open ? 'Ocultar instrucciones' : 'Conectar con un Atajo'}</span>
        </button>
        {open && (
          <>
            <ol className="row !block list-decimal space-y-1.5 pl-9 text-[14px] text-fg-2">
              <li>Abre Atajos → Automatización → Nueva → <b>Hora del día</b> (por ejemplo 7:00 y 20:00) → Ejecutar inmediatamente.</li>
              <li>Agrega <b>Buscar muestras de salud</b> para Pasos, Sueño y Variabilidad de frecuencia cardiaca (de hoy).</li>
              <li>Agrega <b>Buscar eventos del calendario</b> de hoy y con <b>Texto</b> arma una línea por evento: hora y título.</li>
              <li>Agrega <b>Obtener contenido de URL</b>: método POST, la dirección de abajo y los encabezados <code>apikey</code>, <code>x-device-id</code> y <code>Content-Type: application/json</code>.</li>
              <li>En el cuerpo (JSON) usa el formato de abajo, una vez para salud y otra para calendario.</li>
            </ol>
            <CopyField label="Dirección (URL)" value={cfg.url} />
            <CopyField label="Encabezado apikey" value={cfg.apikey} />
            <CopyField label="Encabezado x-device-id" value={cfg.deviceId} />
            <CopyField label="Cuerpo para salud" value={cfg.healthBody} />
            <CopyField label="Cuerpo para calendario" value={cfg.calendarBody} />
          </>
        )}
      </div>
    </Section>
  );
}

/** Guardar y restaurar un respaldo cifrado con contraseña. */
function BackupSection() {
  const [mode, setMode] = useState(null); // null · 'save' · 'restore'
  const [pass, setPass] = useState('');
  const [pending, setPending] = useState(null); // respaldo cifrado leído, esperando contraseña
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const fileRef = useRef(null);

  const reset = () => { setMode(null); setPass(''); setPending(null); setBusy(false); };

  const doSave = async () => {
    if (pass.length < 8) return setMsg('Usa una contraseña de al menos 8 caracteres.');
    setBusy(true); setMsg('');
    try {
      const enc = await encryptBackup(buildBackup(localStorage, __APP_VERSION__), pass);
      const r = await saveBackupFile(enc);
      reset();
      if (r !== 'cancelled') setMsg('Respaldo listo. Guárdalo en Archivos o iCloud Drive y recuerda su contraseña.');
    } catch { setBusy(false); setMsg('No pude crear el respaldo.'); }
  };

  const restoreData = (backup) => {
    if (!window.confirm('¿Restaurar este respaldo? Reemplaza lo que hay en este dispositivo.')) return reset();
    applyBackup(backup);
    window.location.reload();
  };

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMsg('');
    try {
      const obj = JSON.parse(await file.text());
      if (isEncryptedBackup(obj)) { setPending(obj); setMode('restore'); setPass(''); }
      else restoreData(obj); // respaldos de la 4.3.1, sin cifrar
    } catch (err) {
      setMsg(err instanceof SyntaxError ? 'No pude leer ese archivo.' : err.message);
    }
  };

  const doRestore = async () => {
    setBusy(true); setMsg('');
    try { restoreData(await decryptBackup(pending, pass)); }
    catch (err) { setBusy(false); setMsg(err.message); }
  };

  return (
    <Section title="Respaldo"
      note="Guarda tu diario, tus conversaciones y lo que recuerdo de ti en un archivo cifrado. Sin su contraseña nadie puede abrirlo, ni tú: anótala.">
      {mode ? (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); mode === 'save' ? doSave() : doRestore(); }}>
          <label className="block px-1 text-[14px] text-fg-2" htmlFor="backup-pass">
            {mode === 'save' ? 'Elige una contraseña para este respaldo (puede ser tu Llave Maestra)' : 'Contraseña del respaldo'}
          </label>
          <input id="backup-pass" type="password" className="field" value={pass} autoFocus
            autoComplete={mode === 'save' ? 'new-password' : 'current-password'} onChange={(e) => setPass(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-quiet !min-h-[50px]" onClick={reset}>Cancelar</button>
            <button type="submit" className="btn-primary !min-h-[50px]" disabled={busy || !pass}>
              {busy ? 'Un momento…' : mode === 'save' ? 'Guardar' : 'Restaurar'}
            </button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-quiet !min-h-[50px]" onClick={() => { setMode('save'); setMsg(''); }}>Guardar respaldo</button>
          <button className="btn-quiet !min-h-[50px]" onClick={() => fileRef.current?.click()}>Restaurar</button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pick} />
        </div>
      )}
      {msg && <p className="mt-2 px-1 text-[14px] text-accent" role="status">{msg}</p>}
    </Section>
  );
}

/** Bitácora de la carga de la IA, para mandar en una captura si algo falla. */
function AILogDetails() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  let lines = [];
  try { lines = JSON.parse(localStorage.getItem(AI_LOG_KEY) || '[]'); } catch { /* vacío */ }
  const aiState = useStore((s) => s.aiState);
  const header = [
    `Versión ${__APP_VERSION__} · ${navigator.userAgent.match(/(iPhone|iPad|Macintosh)[^;)]*/)?.[0] || 'otro'}`,
    `Estado: ${aiState.status}${aiState.error ? ` · ${aiState.error}` : ''}`,
    `GPU: ${'gpu' in navigator ? 'sí' : 'no'} · Falló GPU antes: ${localStorage.getItem('mqa_webgpu_failed') ? 'sí' : 'no'}`,
    `No cupieron en memoria: ${loadCrashed().map((k) => k.split('/').pop()).join(', ') || 'ninguno'}`,
  ];
  const text = [...header, '', 'Lo más reciente primero:', ...(lines.length ? [...lines].reverse() : ['(sin eventos)'])].join('\n');
  return (
    <div className="mt-2 px-1">
      <button type="button" className="text-[13px] text-fg-3 underline" onClick={() => setOpen((v) => !v)}>
        {open ? 'Ocultar detalles de la carga' : 'Ver detalles de la carga'}
      </button>
      {open && (
        <div className="mt-2 rounded-2xl bg-raised p-3">
          <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words text-[12px] leading-snug text-fg-2">{text}</pre>
          <button type="button" className="btn-quiet mt-2 !min-h-9 text-[13px]"
            onClick={async () => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch { /* sin portapapeles */ } }}>
            {copied ? 'Copiado' : 'Copiar detalles'}
          </button>
        </div>
      )}
    </div>
  );
}

function ModelOption({ checked, disabled, onSelect, title, badge, detail, note }) {
  return (
    <label className={`row ${disabled ? 'opacity-45' : 'cursor-pointer'}`}>
      <input type="radio" name="brain" className="sr-only" checked={checked} disabled={disabled} onChange={onSelect} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-[16px] text-fg">
          {title}
          {badge && <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-accent">{badge}</span>}
        </span>
        <span className="block text-[13px] text-fg-3">{detail}</span>
        {note && <span className="block text-[13px] text-fg-2">{note}</span>}
      </span>
      <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${checked ? 'border-primary bg-primary text-on-primary' : 'border-line'}`}>
        {checked && <Check size={14} strokeWidth={3} />}
      </span>
    </label>
  );
}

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
  const retryAI = useStore((s) => s.retryAI);
  const aiState = useStore((s) => s.aiState);
  const facts = useStore((s) => s.userData.facts) || NO_FACTS;
  const addFacts = useStore((s) => s.addFacts);
  const removeFact = useStore((s) => s.removeFact);
  const [newFact, setNewFact] = useState('');

  const [form, setForm] = useState(() => pickEditable(userData));
  const [vaultReady, setVaultReady] = useState(true);
  const [vaultKey, setVaultKey] = useState('');
  const [vaultMsg, setVaultMsg] = useState('');
  const [device, setDevice] = useState(null); // modelos evaluados para este dispositivo

  useEffect(() => {
    if (!isOpen) return;
    const current = pickEditable(useStore.getState().userData);
    current.brain = resolveChoice(current.brain);
    setForm(current);
    effectiveDevice().then((env) => {
      const speeds = loadSpeeds();
      const auto = pickProfile({ ...env, speeds, crashed: loadCrashed() });
      setDevice({ rated: auto.rated, recommended: auto.modelKey, speeds, gpuFailed: env.gpuFailed && env.gpuAvailable });
    });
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

  const recommended = device && MODELS[device.recommended];

  return (
    <div className="app-frame z-40 flex items-end justify-center md:items-center md:p-6" role="dialog" aria-modal="true" aria-labelledby="settings-title">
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

          <Section title="Inteligencia" note="Todo corre en tu dispositivo. Al cambiar de modelo se descarga una sola vez.">
            <div className="group" role="radiogroup" aria-label="Modelo de inteligencia">
              <ModelOption checked={form.brain === 'AUTO'} onSelect={() => set({ brain: 'AUTO' })}
                title="Automática" badge="Recomendado"
                detail={recommended ? `Para este dispositivo: ${recommended.label}` : 'Revisando tu dispositivo…'}
                note="Elige según memoria, espacio y la velocidad que mide aquí." />
              {(device?.rated || []).map(({ model, sizeMB, fits, reason, cached }) => {
                const tps = device.speeds[model.id];
                const speed = tps === 0 ? 'Cerró la app al cargar' : tps ? `${tps < 5 ? 'Lenta' : 'Rápida'} aquí (${tps.toFixed(0)} palabras/s aprox.)` : '';
                return (
                  <ModelOption key={model.key} checked={form.brain === model.key} disabled={!fits}
                    onSelect={() => set({ brain: model.key })}
                    title={model.label}
                    detail={[fmtSize(sizeMB), cached ? 'descargada' : null, fits ? null : reason].filter(Boolean).join(' · ')}
                    note={[model.blurb, speed].filter(Boolean).join(' ')} />
                );
              })}
            </div>
            <AILogDetails />
            {device?.gpuFailed && (
              <div className="mt-2 px-1 text-[13px] text-fg-2">
                La GPU de este dispositivo se trabó al preparar la IA, así que uso el modo sin GPU: carga más lento pero no se traba.{' '}
                <button type="button" className="text-accent underline" onClick={() => { retryAI(); onClose(); }}>Probar otra vez con GPU</button>
              </div>
            )}
          </Section>

          <Section title="Lo que recuerdo de ti"
            note={`${form.jadeName || 'Tu IA'} lo usa para conversar contigo. Se guarda en este dispositivo. También aprende cuando le dices "recuerda que…".`}>
            <div className="group">
              {facts.length === 0 && (
                <p className="row text-[15px] text-fg-3">Todavía nada. Cuéntale de ti en Conversar.</p>
              )}
              {[...facts].reverse().map((f) => (
                <div key={f.id} className="row !py-1.5">
                  <span className="min-w-0 flex-1 text-[15px] text-fg">{f.text}</span>
                  <button className="icon-btn shrink-0" onClick={() => removeFact(f.id)} aria-label={`Olvidar: ${f.text}`}>
                    <Trash2 size={18} className="text-fg-3" />
                  </button>
                </div>
              ))}
            </div>
            <form className="mt-2 flex gap-2" onSubmit={(e) => {
              e.preventDefault();
              const t = newFact.trim();
              if (t.length >= 3) { addFacts([t]); setNewFact(''); }
            }}>
              <input value={newFact} onChange={(e) => setNewFact(e.target.value)} className="field flex-1"
                placeholder="Agregar algo, p. ej. Mi perro se llama Toby" aria-label="Agregar algo que deba recordar" maxLength={160} />
              <button type="submit" className="btn-quiet !min-h-[50px] !px-4" aria-label="Agregar"><Plus size={20} /></button>
            </form>
          </Section>

          <PhoneSyncGuide />

          <BackupSection />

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
