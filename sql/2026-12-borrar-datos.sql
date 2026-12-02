-- Pulso Joven · Borrar todos tus datos (derecho de supresión, RGPD)
-- Se ejecuta una vez en Supabase (SQL Editor). Se puede volver a ejecutar sin problema.
--
-- pj_borrar_mis_datos(): la llama la app desde «Tu cuenta → Borrar mis datos». Borra, de golpe, todas las filas de quien
-- la llama (auth.uid()) en todas las tablas pj_… del esquema público que tienen user_id, también las que se añadan en el
-- futuro. Si algo falla no borra nada (todo o nada). Devuelve cuántas filas ha borrado de cada tabla.
-- No toca la cuenta de acceso (auth.users): el proyecto la comparte con otra app, que también la usa.

create or replace function public.pj_borrar_mis_datos()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  yo uuid := auth.uid();
  t record;
  n bigint;
  borradas jsonb := '{}'::jsonb;
begin
  if yo is null then
    raise exception 'Hace falta iniciar sesión para borrar tus datos' using errcode = '28000';
  end if;
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.table_name like 'pj\_%' and c.column_name = 'user_id'
    order by c.table_name
  loop
    execute format('delete from public.%I where user_id = $1', t.table_name) using yo;
    get diagnostics n = row_count;
    borradas := borradas || jsonb_build_object(t.table_name, n);
  end loop;
  return borradas;
end;
$$;

-- Solo quien ha iniciado sesión (sin sesión, auth.uid() es nulo y no borraría nada, pero ni se ofrece)
revoke all on function public.pj_borrar_mis_datos() from public, anon;
grant execute on function public.pj_borrar_mis_datos() to authenticated;
