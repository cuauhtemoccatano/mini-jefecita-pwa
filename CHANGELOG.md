# Changelog
All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 4.4.4 — 2026-12-24

- Safari mostraba "Ocurrió un problema varias veces" en iPhone: al preparar Qwen 2.5 sin GPU (q4, 786 MB) el sistema cerraba la página por memoria. Al reabrir, el primer fallo no tenía espera (`retryDue(null)` era verdadero) y la app volvía a cargar el mismo modelo, que la cerraba otra vez.
- Sin GPU se usa la versión q8 de Qwen 2.5 (512 MB): menos memoria al preparar. La q4 dejaba la tabla de palabras sin comprimir.
- Una variante que hizo que el sistema cerrara la app (modelo + compresión) se anota y no se vuelve a cargar sola; se borra lo descargado de ella. Si no queda ninguna, Conversar dice que la IA no cabe en este dispositivo y el resto sigue igual.
- El primer fallo sin GPU también espera 30 min antes de reintentar.
- El respaldo de WebGPU → WASM dentro del worker sólo usa modelos probados sin GPU.

## 4.4.3 — 2026-12-22

- "Blob loading failed" en iPhone (bitácora del 15 Pro Max): el fetch reanudable unía ~100 partes en un solo Blob de 786 MB y Safari no podía leerlo. Ahora devuelve un flujo que lee parte por parte desde Cache Storage.
- Indicador de preparación: modelo, modo (con/sin GPU), tiempo transcurrido y barra en movimiento (sin porcentaje inventado: esa fase no reporta avance).
- Reintento automático de la IA cuando ya falló con y sin GPU: espera 30 min, 2 h, 8 h y luego 1 día entre intentos (al abrir, al volver al frente o cada 5 min con la app abierta). Antes se quedaba parada hasta tocar "Intentar otra vez".
- Una versión nueva de la app olvida los fallos anotados con la anterior y prueba desde cero.

## 4.4.2 — 2026-12-22

- Ajustes abierto rompía el diseño (la barra inferior subía bajo el encabezado): `.app-shell > :not(.ambient)` forzaba `position: relative` sobre la capa de Ajustes.
- La IA mostraba "Descarga en pausa" con la app al frente: cualquier `TypeError` contaba como corte de red y se reintentaba en bucle hasta rendirse. Ahora sólo cuenta un fallo de la descarga (marcado por el fetch reanudable), y nunca después de terminarla.
- Un error real al preparar pasa al siguiente modo (GPU → sin GPU) y se anota.
- Sin GPU, el límite para preparar sube a 4 minutos.
- Bitácora de carga en Ajustes → Inteligencia → "Ver detalles de la carga" (modelo, modo, errores; sin datos personales).

## 4.4.1 — 2026-12-22

### IA en iPhone
- Carga trabada en 99%: si preparar el modelo ya descargado tarda más de 90 s, se corta el worker, se anota que la GPU falló en este dispositivo y se reintenta sin GPU (WASM).
- La detección es por dispositivo y por lo observado (Safari no expone modelo ni RAM): fallo con GPU → modo sin GPU; fallo también sin GPU → se deja de intentar en cada apertura y se ofrece "Intentar otra vez".
- Antes, Automática volvía a elegir un modelo marcado "Cerró la app al cargar". Los ceros heredados en iPhone/iPad se migran a "la GPU falló".
- Ajustes → Inteligencia avisa del modo sin GPU y permite probar otra vez con GPU.

### Diseño
- Franja vacía bajo la barra inferior en la PWA instalada (WebKit 313800): el marco toma la altura de la pantalla en modo app de iOS.

## 4.4.0 — 2026-12-10

### Diario y chat
- La IA puede leer y comentar las últimas entradas del diario solo con permiso: "Platicarlo con…" en el Diario (ya abierto con Face ID) o "Dejar que lea mi diario" en Conversar (pide Face ID). El permiso dura 15 minutos, no se guarda y se puede quitar.
- Corrección: la memoria en la nube podía meter entradas del diario al chat sin Face ID; ahora se filtran mientras el diario está cerrado.

### Respaldo
- El archivo va cifrado (AES-GCM, PBKDF2 con sal aleatoria) con una contraseña elegida al guardarlo. Los respaldos sin cifrar de la 4.3.1 se siguen pudiendo restaurar.

## 4.3.1 — 2026-12-10

### Seguridad
- Llave Maestra nueva: mínimo 8 caracteres y se rechazan llaves comunes (la llave define el cifrado y la identidad en Supabase: dos personas con "1234" compartían datos). Al recuperar se siguen aceptando llaves antiguas.
- Botón "Crear una por mí" (5 palabras + número, generadas con `crypto.getRandomValues`), ver/ocultar y copiar; campo de usuario oculto para que Safari ofrezca guardarla en Contraseñas.

### Respaldo
- Ajustes → Respaldo: guarda un JSON con perfil, memoria, chat, diario, avisos y ejercicio (menú Compartir → Archivos/iCloud Drive) y lo restaura en cualquier dispositivo. Sin cifrar, para que sirva aunque se pierda la llave.

## 4.3.0 — 2026-12-09

### Diseño
- Sistema visual nuevo ("Presencia"): fondo de noche, un solo acento (el color del aura) y la esfera del onboarding como presencia de la IA en toda la app.
- Se retiró `style.css` (1,883 líneas). Su `* { margin:0; padding:0 }` sin capa anulaba todos los espaciados de Tailwind.
- Tipografía del sistema (SF Pro y SF Pro Rounded); ya no se descarga Outfit de Google Fonts.
- iPad: riel lateral con etiquetas y encabezado arriba (antes quedaba fuera de la pantalla). Mac: barra lateral.
- iPhone: `viewport-fit=cover` y áreas seguras; el zoom ya no está bloqueado.
- Inicio: frase de la IA validada y guardada por momento del día (con frases propias de respaldo), lista "Para hoy" y datos de salud solo si llegaron de verdad.
- Calma: respiración guiada 4 s / 6 s en lugar del icosaedro de three.js (se quitó la dependencia).
- Salud: racha por días distintos, semana visible y tiempos rápidos.
- Avisos: casillas y borrar de 44 px, deshacer al borrar, pendientes y hechos separados.
- Diario, Conversar, Ajustes (hoja inferior) y bienvenida rediseñados, con textos en español sencillo.
- Se quitaron el botón flotante y el "Comando Neuronal" (duplicaban Conversar).

### Correcciones
- Ya no se muestran valores inventados (85 % de energía, 7 días de racha, HRV 52).
- SmolLM2 se retiró: casi no habla español.

### Salud y calendario del iPhone
- Nuevo camino para que un Atajo de iPhone mande Salud y Calendario: POST a la tabla `phone_sync` de Supabase (RLS por x-device-id); la app los recoge al abrirse y los borra. El camino por URL no llegaba a la app instalada (iOS 17+ separa sus datos de Safari).
- Inicio muestra el próximo evento del día y el chat conoce tu agenda de hoy.
- Ajustes trae la guía y los datos para armar el Atajo.
- Requiere ejecutar `supabase/migrations/20261209_phone_sync.sql`.

### IA
- El chat recuerda: guarda en el dispositivo "lo que sé de ti" (al decir "recuerda que…" o aprendiéndolo de la conversación, con un filtro que descarta datos que no salieron de tus palabras). Se puede ver, agregar y borrar en Ajustes. Con Llave Maestra se respalda cifrado.
- Cinco modelos para elegir en Ajustes: Qwen 3.5 0.8B, LFM2 1.2B, Gemma 3 1B, Llama 3.2 1B y Qwen 2.5 0.5B. Cada uno muestra su tamaño, si ya está descargado y si cabe en el dispositivo.
- "Automática" decide con el tipo de dispositivo, la memoria (donde el navegador la expone), los límites de la GPU, el espacio libre y la velocidad medida en el propio dispositivo. iPhone: Qwen 3.5 0.8B; iPad y Mac: Gemma 3 1B. Un modelo lento o que cerró la app se evita después.
- La descarga del modelo ya no se pierde si la app pasa a segundo plano: se baja en partes de 8 MB guardadas en el dispositivo y, al volver o recuperar la red, continúa donde iba. Un corte de red ya no hace que se cambie a otro modelo.
- Modelo nuevo por defecto en iPhone, iPad y Mac con WebGPU: Qwen 3.5 0.8B (≈ 600 MB). En pruebas lado a lado (Qwen 2.5 0.5B, Qwen3 0.6B, Qwen 3.5 0.8B y Llama 3.2 1B) fue el de mejor español y carga más rápido que Llama.
- Qwen 2.5 0.5B queda como respaldo y para equipos sin WebGPU. Llama 3.2 1B, solo si se elige a mano.
- Se desactiva el "modo pensar" de Qwen 3.x (`enable_thinking: false`).
- La frase de Inicio usa ejemplos y decodificación sin azar, y se descarta si trae cifras, emojis o palabras raras.

## [4.2.2] - 2026-12-09
### Fixed
- **Actualizaciones en Safari/PWA:** `index.html` ya no se precachea; la navegación va red-primero (con copia offline). Antes Safari abría siempre el HTML viejo y por tanto el bundle viejo.
- **Detector de versión:** compara el build en ejecución (`__BUILD_ID__`) con `/version.json` al abrir y cada vez que la app vuelve a primer plano; recarga una sola vez por build nuevo.
- **Inicio:** indica "al día" o "Hay una versión nueva · Actualizar".
- **Headers:** `/`, `version.json` y `changelog.json` sin caché.

## [4.2.1] - 2026-12-09
### Added
- **Inicio:** muestra `v{versión} · build {id}` y el modelo de IA activo (GPU/CPU y precisión) para saber si la app está actualizada.

## [4.2.0] - 2026-12-08
### Fixed
- **Diario:** faltaban imports (`useState`, `useEffect`, `saveMemory`, íconos) y `handleAuth`; abrirlo dejaba la app en negro.
- **Chat:** las preguntas y respuestas ahora se guardan en `chatHistory` (tope de 60 mensajes; el modelo ve los últimos 10).
- **Arranque sin Supabase:** el cliente solo se crea si hay variables de entorno.
- **Llave Maestra:** la llave y el `device_id` se derivan de la contraseña (PBKDF2), así la recuperación funciona en otro dispositivo; la llave se guarda como `CryptoKey` no extraíble en IndexedDB.
- **Service worker:** ya no borra el precache de Workbox ni los modelos (`transformers-cache`) al activarse.
- **AutoUpdateGuard y "Forzar actualización":** limpian la app sin borrar los modelos descargados.
- **Versión:** `__APP_VERSION__` en Ajustes; `version.json`/`changelog.json` se generan solo en `dist/`.
- **Salud:** `syncHealthFromParams` (Atajos de Apple) se ejecuta al abrir la app y `useHealth` muestra su sugerencia en Inicio.

### Changed
- **IA local por dispositivo:** Mac/iPad con WebGPU → Llama 3.2 1B (q4f16 si hay `shader-f16`); iPhone o sin WebGPU → Qwen 2.5 0.5B en q4. Fallback automático WebGPU → WASM y a un modelo más ligero si Safari se cierra durante la carga.
- **Prompt:** se usa la plantilla de chat de cada modelo (Transformers.js) en lugar de armarla a mano.
- **Rendimiento:** progreso de descarga limitado a 1 mensaje por punto porcentual; `App` usa selectores finos; se eliminó el puente de escritura a las keys legacy.

## [3.0.4] - 2026-03-27
### 🔥 Evolución de Inteligencia (Hardware Accelerated)
- **Engine Upgrade**: Migración a **Transformers.js v3** con soporte oficial para **WebGPU**.
- **Hardware Sync**: Detección automática de GPU (Mac/iPhone) para aceleración por hardware.
- **Nuevos Cerebros**:
  - **MASTER**: `Llama-3.2-1B-Instruct` (Optimizado para Mac M2).
  - **ULTRA/PRO**: `Qwen2.5-0.5B-Instruct` (Máximo razonamiento para iPhone 15/14 Pro).
  - **NORMAL**: `SmolLM2-135M-Instruct` (Eficiencia máxima).
- **Feedback Visual**: Porcentaje de descarga real mostrado directamente en el chat.
- **Estabilidad**: Corregidos errores de referencias nulas en `initZenMode`.


## [3.0.1] - 2026-03-26
### Fixed
- **Fluidez de Navegación:** Corregido el bloqueo de la barra de pestañas cuando el Diario está en estado de protección biométrica.

## [3.0.0] - 2026-03-26
### Added
- **Sentient Core:** Transplante de 5 nuevas habilidades locales de inteligencia y privacidad (`ai-analyzer`, `wellally-tech`, etc.).
- **Sentinel Brain:** Lógica de análisis de estrés integrada en el arranque del sistema.
- **Protocolo de Agentes v3.0:** Actualización de `AGENTS.md` para reflejar la nueva consciencia del objeto.

### Changed
- **Identidad de Sistema:** Elevación de todas las capas (sw.js, package.json, index.html) a la versión 3.0.0.

## [2.9.0] - 2026-03-26
### Added
- **Inteligencia Vital:** Sistema de sincronización proactiva con datos de salud (Pasos, Energía, HRV).
- **Interfaz de Cuidado:** Nueva tarjeta dinámica en Inicio que sugiere el Santuario Zen tras detectar estrés.
- **HealthSync Manager:** Motor de recepción de señales vitales vía Atajos de Apple (URL Params).

### Fixed
- **Optimización de Renderizado:** El motor 3D ahora respeta el ciclo de visibilidad de la pestaña.

## [2.8.0] - 2026-03-26
### Added
- **Materia Viva (3D):** Integración de Three.js con cristales geométricos reales en el Santuario.
- **Paisaje Sonoro:** Sintetizador de audio orgánico (Web Audio) con tonos de cristal reactivos.
- **Micro-háptica:** Feedback táctil refinado siguiendo estándares HIG de Apple.

### Changed
- **Ritmo Tipográfico:** Reajuste del espaciado vertical y vertical rhythm en tarjetas de Inicio (v2.8.0 standards).

## [2.6.0] - 2026-03-20
### Added
- Edición inicial "Stability First".
- Local AI integration with SmolLM2.
- Tabbed navigation system.
- Basic HealthKit shortcut integration.
