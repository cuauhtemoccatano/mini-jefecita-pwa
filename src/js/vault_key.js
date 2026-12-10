/**
 * Reglas y generador de la Llave Maestra.
 *
 * La llave define a la vez el cifrado y la identidad en Supabase (ver crypto_engine.js):
 * dos personas con la misma llave compartirían datos. Por eso una llave NUEVA debe ser
 * larga y poco común. Las llaves antiguas (desde 4 caracteres) se siguen aceptando al
 * recuperar, para no dejar a nadie fuera de sus datos.
 */

export const MIN_NEW_KEY = 8;

// ~240 palabras cortas y fáciles de escribir en un teléfono (sin acentos ni ñ)
const WORDS = (
  'agua aire alba alma amigo ancla arbol arena arroz astro aura avena barco barro beso bosque brisa buho cacao cafe ' +
  'calma campo canto cielo cisne clavo cobre cofre colina coral costa cuarzo cuento cueva dalia delfin diente duna ' +
  'eco eje faro fiesta flor foca fresa fruta fuego gato globo gota grano grillo guante hada hielo hierba higo hoja ' +
  'hongo huerto humo isla jade jardin jazmin junco lago lana lapiz laurel leche lento leon libro lima limon lince ' +
  'lirio llama lluvia lobo loro luna lupa madera maiz mango manto mapa mar marea mesa miel mimo mirlo monte mora ' +
  'musgo nardo nido niebla noche nube nuez oasis ola olivo onda oro oso otono palma pan panda papel pato pausa ' +
  'perla pez piano pino pluma polen pozo prado puente puerto pulpo queso raiz rama rana rayo red reloj rio roble ' +
  'roca rocio rosa rubi ruta sal salvia selva sierra sol sombra sueno surco tallo tarde tierra tigre tinta trigo ' +
  'trueno tulipan uva vaca valle vela verano viento vino violeta yegua yerba zafiro zorro abeja acero adobe ' +
  'agave alamo alce almendra anis apio arce atole avion bahia balsa bambu barca baya brote cabra cactus canela ' +
  'caracol cardo cedro cereza chile cima ciruela cometa concha copo cosecha cumbre durazno elote estrella fogata ' +
  'gaviota geranio girasol granada guayaba helecho hormiga iris jaguar kiwi lagarto lavanda manzana mariposa menta ' +
  'nopal nutria orquidea pajaro paloma papaya pepino pimienta pradera quetzal romero sandia semilla tejon tomate ' +
  'tortuga tucan vainilla venado volcan'
).split(' ');

function randomInt(max) {
  const buf = new Uint32Array(1);
  // Rechazo para evitar sesgo de módulo
  const limit = Math.floor(0x100000000 / max) * max;
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return buf[0] % max;
}

/** Ej.: "luna-cobre-pino-marea-sol-41". 5 palabras + 2 dígitos ≈ 46 bits (con PBKDF2 de 310 mil vueltas). */
export function generateKey(words = 5) {
  const parts = Array.from({ length: words }, () => WORDS[randomInt(WORDS.length)]);
  return `${parts.join('-')}-${String(randomInt(90) + 10)}`;
}

const COMMON = /^(1234|12345|123456|1234567|12345678|123456789|qwerty|password|contrase(n|ñ)a|mijefecita|jefecita|abcdefgh)/i;

/** Valida una llave NUEVA. Devuelve '' si está bien o el mensaje a mostrar. */
export function checkNewKey(key) {
  if (key.length < MIN_NEW_KEY) return `Usa al menos ${MIN_NEW_KEY} caracteres. Mejor aún, toca "Crear una por mí".`;
  if (/^(.)\1+$/.test(key) || COMMON.test(key) || /^\d+$/.test(key)) return 'Esa llave es muy fácil de adivinar. Usa palabras o toca "Crear una por mí".';
  return '';
}

export const WORD_COUNT = WORDS.length;
