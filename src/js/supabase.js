/**
 * src/js/supabase.js
 * Cliente oficial de Supabase integrado con el sistema de Mini Jefecita.
 * Si faltan las variables de entorno, exporta `null` en lugar de romper el arranque:
 * todo el código que lo usa debe pasar primero por `isSupabaseConfigured()`.
 */
import { createClient } from '@supabase/supabase-js';
import { ENV, isSupabaseConfigured } from '../lib/env.js';

export const supabase = isSupabaseConfigured()
    ? createClient(ENV.SUPABASE_URL, ENV.SUPABASE_KEY, {
        global: {
            get headers() {
                return { 'x-device-id': localStorage.getItem('mqa_device_id') || 'unknown' };
            }
        }
    })
    : null;
