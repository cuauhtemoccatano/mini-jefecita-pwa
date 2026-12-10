import { useState, useCallback, useEffect } from 'react';
import { useStore } from '../store/useStore';

const CRED_KEY = 'mqa_journal_cred_id';

/**
 * Pide Face ID / Touch ID / código del dispositivo (WebAuthn con autenticador de la
 * plataforma). La primera vez registra una credencial local; después la verifica.
 * Devuelve true si la persona se verificó. Si el navegador no tiene WebAuthn, deja
 * pasar (no hay forma de verificar y bloquear para siempre sería peor).
 */
export async function verifyUser() {
  if (!window.PublicKeyCredential) {
    console.warn('WebAuthn no disponible: se abre sin verificación');
    return true;
  }
  const challenge = new Uint8Array(32);
  window.crypto.getRandomValues(challenge);
  const credIdBase64 = localStorage.getItem(CRED_KEY);

  if (!credIdBase64) {
    const credential = await navigator.credentials.create({
      publicKey: {
        rp: { name: 'Mini Jefecita', id: window.location.hostname },
        user: { id: new Uint8Array([1, 2, 3, 4]), name: 'jade_user', displayName: 'Usuario' },
        challenge,
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
      },
    });
    if (credential) {
      localStorage.setItem(CRED_KEY, btoa(String.fromCharCode(...new Uint8Array(credential.rawId))));
    }
  } else {
    const rawId = Uint8Array.from(atob(credIdBase64), (c) => c.charCodeAt(0));
    await navigator.credentials.get({
      publicKey: { challenge, allowCredentials: [{ id: rawId, type: 'public-key' }], userVerification: 'required' },
    });
  }
  return true;
}

/** Face ID y, si pasa, deja que la IA lea el diario un rato (ver store.diaryAccessUntil). */
export async function unlockDiaryForAI() {
  await verifyUser();
  useStore.getState().grantDiaryAccess();
}

/**
 * useAuth: estado de bloqueo del Diario con Face ID.
 * @param {{ auto?: boolean }} opts  auto: pedir Face ID al montar si ya hay credencial
 */
export function useAuth({ auto = true } = {}) {
  const [isLocked, setIsLocked] = useState(true);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [error, setError] = useState(null);

  const authenticate = useCallback(async () => {
    try {
      setIsAuthenticating(true);
      setError(null);
      await verifyUser();
      setIsLocked(false);
      if (window.navigator?.vibrate) window.navigator.vibrate(10);
      return true;
    } catch (err) {
      console.error('🔐 Auth Hook Error:', err);
      setError(err.message || 'Error de autenticación');
      return false;
    } finally {
      setIsAuthenticating(false);
    }
  }, []);

  const lock = useCallback(() => setIsLocked(true), []);

  useEffect(() => {
    if (auto && localStorage.getItem(CRED_KEY)) authenticate();
  }, [auto, authenticate]);

  return { isLocked, isAuthenticating, error, authenticate, lock };
}
