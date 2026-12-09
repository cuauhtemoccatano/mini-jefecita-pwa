# Mini Jefecita

## Qué es
Una app de acompañamiento personal (PWA) en español. Una IA que la persona nombra en el onboarding (por defecto "Jade") la acompaña en el día: le habla en Inicio, conversa con ella, le recuerda cosas, guarda su diario y le ayuda a calmarse.

## Para quién
Una sola persona, en su iPhone y iPad (PWA instalada desde Safari) y a veces en su Mac. Uso típico: momentos cortos y tranquilos, muchas veces de noche, con una mano.

## Qué la hace distinta
- La IA corre en el dispositivo (Transformers.js + WebGPU). Las conversaciones no salen del teléfono.
- El diario está protegido con Face ID / Touch ID (WebAuthn).
- Una Llave Maestra cifra los datos y permite recuperarlos en otro dispositivo (Supabase opcional).
- Datos de salud entran desde Atajos de Apple (`?steps=..&hrv=..`).

## Secciones
Inicio · Salud (actividad física) · Avisos · Diario · Conversar · Calma (respiración) · Ajustes · Onboarding.

## Tono
Español cálido, sencillo y de tú. La IA habla como alguien cercano, no como un sistema. Sin jerga técnica ("neuronal", "inferencia", "enlace") ni tono místico ("consagrar", "santuario").

## Reglas de producto
- Nunca mostrar datos inventados: si no hay dato, se dice que no hay.
- Lo que diga la IA en pantallas fijas se valida; si sale mal, se usa una frase escrita por nosotros.
- Detalles técnicos (modelo, GPU, build) solo en un lugar discreto.
