-- ============================================================
-- Mini Jefecita — phone_sync (salud y calendario desde Atajos de iPhone)
-- Ejecutar en el SQL Editor de Supabase. NO aplicado automáticamente.
--
-- Flujo: un Atajo de iPhone lee Salud y Calendario y hace POST a
--   {SUPABASE_URL}/rest/v1/phone_sync  (headers: apikey, x-device-id)
-- La app, al abrirse, lee las filas de su device_id, las aplica y las borra.
-- RLS: cada dispositivo solo ve, inserta y borra filas con su propio x-device-id
-- (mismo modelo que el resto de tablas, ver supabase_rls.sql).
-- ============================================================

create table if not exists phone_sync (
    id          bigint generated always as identity primary key,
    device_id   text        not null,
    kind        text        not null check (kind in ('health', 'calendar')),
    payload     jsonb       not null,
    created_at  timestamptz not null default now(),
    -- Evita abusos: un envío no puede pesar más de ~32 KB
    constraint phone_sync_payload_size check (pg_column_size(payload) < 32768)
);

create index if not exists phone_sync_device_idx on phone_sync (device_id, created_at desc);

alter table phone_sync enable row level security;

create policy "device ve su phone_sync"
    on phone_sync for select
    using (device_id = current_setting('request.headers', true)::json->>'x-device-id');

create policy "device inserta su phone_sync"
    on phone_sync for insert
    with check (device_id = current_setting('request.headers', true)::json->>'x-device-id');

create policy "device borra su phone_sync"
    on phone_sync for delete
    using (device_id = current_setting('request.headers', true)::json->>'x-device-id');

-- Sin update: los envíos son de solo agregar.
