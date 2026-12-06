-- Pulso Joven · Seguir tus inversiones (y metas invertidas)
-- Se ejecuta una vez en Supabase (SQL Editor). Se puede volver a ejecutar sin problema. No toca ningún dato.
--
-- Tus inversiones son cuentas de tipo «Inversión» de «Tu dinero» (pj_cuentas): su saldo es lo que valen ahora.
-- 1) pj_cuentas.aportado: lo que has puesto en total, para saber cuánto ganas o pierdes.
-- 2) pj_cuentas.historial: los valores que vas apuntando ([{ "fecha", "valor", "aportado" }]), para ver cómo ha ido.
-- 3) pj_metas.perfil: si el dinero de una meta está invertido, con qué perfil (prudente, equilibrado o decidido).
-- Las tablas ya tienen RLS: cada persona solo ve y cambia lo suyo.

alter table public.pj_cuentas add column if not exists aportado numeric
  check (aportado is null or aportado >= 0);
alter table public.pj_cuentas add column if not exists historial jsonb
  check (historial is null or jsonb_typeof(historial) = 'array');
alter table public.pj_metas add column if not exists perfil text
  check (perfil is null or perfil in ('prudente', 'equilibrado', 'decidido'));
