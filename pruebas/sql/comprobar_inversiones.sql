-- Inversiones (sql/2026-12-inversiones.sql): lo aportado no puede ser negativo, el historial es una lista y el perfil de
-- una meta es uno de los tres; y cada persona sigue viendo solo sus cuentas
grant select, insert, update, delete on public.pj_cuentas to authenticated;
set role authenticated;
select set_config('prueba.uid', '11111111-1111-1111-1111-111111111111', false);
insert into public.pj_cuentas (nombre, tipo, saldo, aportado, historial)
  values ('Fondo indexado', 'inversion', 1180, 1100, '[{"fecha": "2026-11-01", "valor": 1050, "aportado": 1000}, {"fecha": "2026-12-01", "valor": 1180, "aportado": 1100}]');
select public.debe_fallar($q$insert into public.pj_cuentas (nombre, tipo, saldo, aportado) values ('Mal', 'inversion', 10, -5)$q$);          -- aportado negativo
select public.debe_fallar($q$insert into public.pj_cuentas (nombre, tipo, saldo, historial) values ('Mal', 'inversion', 10, '{"a": 1}')$q$);  -- el historial es una lista
update public.pj_cuentas set aportado = 1200, historial = historial || '[{"fecha": "2026-12-06", "valor": 1290, "aportado": 1200}]'::jsonb, saldo = 1290 where nombre = 'Fondo indexado';
select set_config('prueba.uid', '22222222-2222-2222-2222-222222222222', false);
do $$ begin assert (select count(*) from public.pj_cuentas where nombre = 'Fondo indexado') = 0, 'la persona 2 no ve las inversiones de la 1'; end $$;
reset role;
do $$ begin
  assert (select jsonb_array_length(historial) from public.pj_cuentas where nombre = 'Fondo indexado') = 3, 'el historial guarda cada valor';
  assert (select aportado from public.pj_cuentas where nombre = 'Fondo indexado') = 1200, 'lo aportado se actualiza';
end $$;
-- Metas: el perfil es opcional y solo uno de los tres
insert into public.pj_metas (user_id, nombre, objetivo, ahorrado, perfil) values ('11111111-1111-1111-1111-111111111111', 'Piso', 20000, 1000, 'equilibrado');
insert into public.pj_metas (user_id, nombre, objetivo, ahorrado) values ('11111111-1111-1111-1111-111111111111', 'Viaje', 600, 100);
select public.debe_fallar($q$insert into public.pj_metas (user_id, nombre, objetivo, ahorrado, perfil) values ('11111111-1111-1111-1111-111111111111', 'Mal', 1, 0, 'loco')$q$);
