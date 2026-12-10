import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, Eye, EyeOff, Sparkles } from 'lucide-react';
import { useStore } from '../js/store/useStore';
import { unlockVault } from '../js/crypto_engine.js';
import { generateKey, checkNewKey } from '../js/vault_key.js';
import { restoreProfile, syncProfile, isSupabaseConfigured } from '../js/rag_engine.js';

const ease = [0.16, 1, 0.3, 1];

/**
 * Bienvenida: la esfera se presenta, pregunta tu nombre, le pones nombre
 * y creas la Llave Maestra que cifra tus datos.
 */
export default function OnboardingCeremony() {
  const setUserData = useStore((s) => s.setUserData);
  const [step, setStep] = useState(0); // 0 saludo · 1 tu nombre · 2 su nombre · 3 llave
  const [userName, setUserName] = useState('');
  const [aiName, setAiName] = useState('');
  const [vaultKey, setVaultKey] = useState('');
  const [recovering, setRecovering] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (step !== 0) return;
    const t = setTimeout(() => setStep(1), 2600);
    return () => clearTimeout(t);
  }, [step]);

  useEffect(() => setError(''), [step, recovering]);

  const next = (e) => {
    e.preventDefault();
    if (step === 1) {
      if (!userName.trim()) return setError('Escribe tu nombre para continuar.');
      setUserData({ name: userName.trim() });
      setStep(2);
    } else if (step === 2) {
      if (!aiName.trim()) return setError('Elige un nombre para mí.');
      setUserData({ jadeName: aiName.trim() });
      setStep(3);
    } else if (step === 3) {
      finish();
    }
  };

  const finish = async () => {
    // Al recuperar se aceptan llaves antiguas (desde 4); una llave nueva debe ser segura
    if (recovering && vaultKey.length < 4) return setError('Escribe tu llave completa.');
    if (!recovering) { const problem = checkNewKey(vaultKey); if (problem) return setError(problem); }
    try {
      setBusy(true);
      setError('');
      await unlockVault(vaultKey); // la misma llave da la misma identidad en cualquier dispositivo
      if (recovering) {
        if (!isSupabaseConfigured()) throw new Error('Recuperar datos necesita la nube, y no está configurada.');
        const restored = await restoreProfile();
        if (!restored) throw new Error('No encontré datos guardados con esa llave. Revisa que esté bien escrita.');
        setUserData({ ...restored, onboarded: true });
      } else {
        setUserData({ onboarded: true });
        syncProfile();
      }
    } catch (err) {
      console.error('Bienvenida:', err);
      setError(err.message?.startsWith('No ') || err.message?.startsWith('Recuperar') ? err.message : 'Algo salió mal. Intenta otra vez.');
      setBusy(false);
    }
  };

  const orbScale = [0.8, 1, 1.15, 1.3][step];
  const name = aiName.trim();

  return (
    <main className="fixed inset-0 flex flex-col bg-ink" style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }}>
      <div className="flex h-14 items-center px-3">
        {(step === 2 || step === 3) && !busy && (
          <button className="icon-btn" aria-label="Atrás" onClick={() => { setRecovering(false); setStep(step - 1); }}>
            <ChevronLeft size={26} />
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col items-center justify-center px-8 pb-16">
        <motion.span
          className="orb"
          data-state={busy ? 'thinking' : 'idle'}
          aria-hidden="true"
          style={{ '--orb-size': '112px' }}
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: busy ? 1.5 : orbScale, opacity: 1 }}
          transition={{ duration: 1.4, ease }}
        />

        <div className="mt-14 w-full max-w-[340px] text-center">
          <AnimatePresence mode="wait">
            <motion.form
              key={`${step}-${recovering}`}
              onSubmit={next}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.6, ease, delay: 0.15 } }}
              exit={{ opacity: 0, y: -8, transition: { duration: 0.25 } }}
            >
              {step === 0 && (
                <p className="font-round text-[24px] font-medium">Hola. Qué gusto conocerte.</p>
              )}

              {step === 1 && (
                <>
                  <h1 className="font-round text-[26px] font-semibold">¿Cómo te llamas?</h1>
                  <input className="field mt-8 text-center text-[20px]" aria-label="Tu nombre" placeholder="Tu nombre"
                    value={userName} onChange={(e) => setUserName(e.target.value)} autoFocus autoComplete="given-name" enterKeyHint="next" />
                </>
              )}

              {step === 2 && (
                <>
                  <h1 className="font-round text-[26px] font-semibold">Mucho gusto, {userName.trim()}.<br />¿Cómo quieres llamarme?</h1>
                  <input className="field mt-8 text-center text-[20px]" aria-label="Mi nombre" placeholder="Por ejemplo, Jade"
                    value={aiName} onChange={(e) => setAiName(e.target.value)} autoFocus autoComplete="off" enterKeyHint="next" />
                </>
              )}

              {step === 3 && (
                <>
                  <h1 className="font-round text-[26px] font-semibold">
                    {recovering ? 'Escribe tu Llave Maestra' : 'Una llave para tu memoria'}
                  </h1>
                  <p className="mt-3 text-[15px] text-fg-2">
                    {recovering
                      ? 'Con ella recupero lo que guardaste en otro dispositivo.'
                      : 'Con ella cifro lo que me cuentas y puedes recuperarlo en otro dispositivo. Guárdala bien: si la olvidas no se puede recuperar.'}
                  </p>
                  {/* Usuario oculto: así Safari ofrece guardar la llave en Contraseñas */}
                  <input type="text" name="username" autoComplete="username" value={userName || 'Mini Jefecita'} readOnly hidden />
                  <div className="relative mt-6">
                    <input type={showKey ? 'text' : 'password'} name="password"
                      className={`field pl-12 pr-12 text-center ${showKey ? 'text-[15px]' : 'text-[18px]'}`} aria-label="Llave Maestra" placeholder="Tu llave"
                      value={vaultKey} onChange={(e) => { setVaultKey(e.target.value); setCopied(false); }} autoFocus
                      autoCapitalize="none" autoCorrect="off" spellCheck={false}
                      autoComplete={recovering ? 'current-password' : 'new-password'} enterKeyHint="go" />
                    <button type="button" className="icon-btn absolute right-1 top-1/2 -translate-y-1/2"
                      aria-label={showKey ? 'Ocultar llave' : 'Mostrar llave'} onClick={() => setShowKey((v) => !v)}>
                      {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  {!recovering && (
                    <div className="mt-3 flex gap-2">
                      <button type="button" className="btn-quiet flex-1 !min-h-[44px] text-[15px]"
                        onClick={() => { setVaultKey(generateKey()); setShowKey(true); setCopied(false); setError(''); }}>
                        <Sparkles size={16} className="mr-1.5 inline" aria-hidden="true" />Crear una por mí
                      </button>
                      {vaultKey && (
                        <button type="button" className="btn-quiet !min-h-[44px] !px-4 text-[15px]"
                          onClick={async () => { try { await navigator.clipboard.writeText(vaultKey); setCopied(true); } catch { /* sin portapapeles */ } }}>
                          {copied ? 'Copiada' : 'Copiar'}
                        </button>
                      )}
                    </div>
                  )}
                  {!recovering && (
                    <p className="mt-3 text-[13px] text-fg-3">Guárdala en Contraseñas o en un lugar seguro. Si tu iPhone te ofrece guardarla, acepta.</p>
                  )}
                </>
              )}

              <p className="mt-3 min-h-[22px] text-[14px] text-red-300" role="alert">{error}</p>

              {step > 0 && (
                <button type="submit" className="btn-primary mt-4 w-full" disabled={busy}>
                  {step === 3 ? (busy ? 'Un momento…' : recovering ? 'Recuperar mis datos' : `Empezar con ${name || 'tu compañera'}`) : 'Continuar'}
                </button>
              )}

              {step === 3 && !busy && (
                <button type="button" className="btn-quiet mt-3 w-full !bg-transparent text-fg-2" onClick={() => setRecovering(!recovering)}>
                  {recovering ? 'Crear una llave nueva' : 'Ya tengo una llave'}
                </button>
              )}
            </motion.form>
          </AnimatePresence>
        </div>
      </div>
    </main>
  );
}
