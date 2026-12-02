-- Borrar mis datos (sql/2026-12-borrar-datos.sql): borra todo lo de quien la llama en todas las tablas pj_ y nada ajeno;
-- sin sesión no se puede llamar
reset role;
insert into public.pj_transacciones (user_id, fecha, descripcion, importe) values
  ('11111111-1111-1111-1111-111111111111', '2026-11-01', 'MERCADONA', 20), ('11111111-1111-1111-1111-111111111111', '2026-11-02', 'BAR', 5),
  ('22222222-2222-2222-2222-222222222222', '2026-11-01', 'ZARA', 30);
insert into public.pj_cuentas (user_id, nombre) values ('11111111-1111-1111-1111-111111111111', 'Hucha'), ('22222222-2222-2222-2222-222222222222', 'Cartera');
insert into public.pj_fijos (user_id, nombre, categoria, importe, dia) values ('11111111-1111-1111-1111-111111111111', 'Mensualidad', '💰 Mensualidad', 400, 30);
insert into public.pj_codigos_atajo (user_id) values ('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222') on conflict do nothing;
-- Una tabla que no es de Pulso Joven (de la otra app), con el mismo user_id: no se toca
create table if not exists public.otra_app (user_id uuid, dato text);
insert into public.otra_app values ('11111111-1111-1111-1111-111111111111', 'no es mío');

-- Cuántas filas tiene la persona 1 en cada tabla antes de borrar (las otras comprobaciones también le han dejado datos)
create table public.antes as
  select 'pj_transacciones' t, count(*) n from public.pj_transacciones where user_id = '11111111-1111-1111-1111-111111111111'
  union all select 'pj_cuentas', count(*) from public.pj_cuentas where user_id = '11111111-1111-1111-1111-111111111111'
  union all select 'pj_fijos', count(*) from public.pj_fijos where user_id = '11111111-1111-1111-1111-111111111111'
  union all select 'pj_codigos_atajo', count(*) from public.pj_codigos_atajo where user_id = '11111111-1111-1111-1111-111111111111';
grant select on public.antes to authenticated;
-- Y cuántas hay de los demás, que no deben cambiar
create table public.ajenas as
  select (select count(*) from public.pj_transacciones where user_id <> '11111111-1111-1111-1111-111111111111') tx,
         (select count(*) from public.pj_cuentas where user_id <> '11111111-1111-1111-1111-111111111111') cu;

set role anon;
select public.debe_fallar($q$select public.pj_borrar_mis_datos()$q$);   -- sin sesión no se puede
set role authenticated;
select set_config('prueba.uid', '', false);
select public.debe_fallar($q$select public.pj_borrar_mis_datos()$q$);   -- sin saber quién es, tampoco
select set_config('prueba.uid', '11111111-1111-1111-1111-111111111111', false);
do $$ declare r jsonb := public.pj_borrar_mis_datos(); begin
  assert not exists (select from public.antes a where (r->>a.t)::bigint is distinct from a.n), 'dice cuántas ha borrado de cada tabla: ' || r::text;
  assert (r->>'pj_transacciones')::int >= 2, 'ha borrado movimientos';
  assert not r ? 'otra_app', 'solo las tablas pj_';
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.pj_transacciones where user_id = '11111111-1111-1111-1111-111111111111') = 0, 'no quedan movimientos suyos';
  assert (select count(*) from public.pj_cuentas where user_id = '11111111-1111-1111-1111-111111111111') = 0, 'ni cuentas';
  assert (select count(*) from public.pj_codigos_atajo where user_id = '11111111-1111-1111-1111-111111111111') = 0, 'ni el código del atajo';
  assert (select count(*) from public.pj_transacciones where user_id <> '11111111-1111-1111-1111-111111111111') = (select tx from public.ajenas), 'los movimientos de los demás siguen';
  assert (select count(*) from public.pj_cuentas where user_id <> '11111111-1111-1111-1111-111111111111') = (select cu from public.ajenas), 'y sus cuentas también';
  assert (select count(*) from public.otra_app) = 1, 'la tabla de la otra app no se toca';
  assert (select count(*) from auth.users where id = '11111111-1111-1111-1111-111111111111') = 1, 'la cuenta de acceso no se borra (la comparte la otra app)';
  assert (select prosecdef and proconfig::text like '%search_path%' from pg_proc where proname = 'pj_borrar_mis_datos'), 'con permisos especiales y search_path fijo';
end $$;
drop table public.otra_app, public.antes, public.ajenas;
