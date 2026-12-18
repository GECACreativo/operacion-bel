-- 0026 · Cuentas de prueba: al crearse la cuenta quedan con todas las misiones de su ruta habilitadas
-- (cuestionarios y retos disponibles sin asistencia) y con la matrícula cancelada, para no contar en el tablero.
-- No modifica datos de nadie más.

create table if not exists cuentas_prueba (
  correo   text primary key,
  motivo   text not null,
  creado_en timestamptz not null default now()
);
alter table cuentas_prueba enable row level security;
create policy gestion on cuentas_prueba for all to authenticated using (es_gestor()) with check (es_gestor());

create or replace function preparar_cuenta_prueba(p_perfil uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v_n int; v_motivo text;
begin
  select c.motivo into v_motivo from cuentas_prueba c join perfiles p on lower(p.correo) = c.correo where p.id = p_perfil;
  if v_motivo is null then return 0; end if;
  insert into habilitaciones (perfil_id, modulo_codigo, motivo)
  select distinct p_perfil, rm.modulo_codigo, 'Cuenta de prueba: ' || v_motivo
    from rol_modulo rm join modulos m on m.codigo = rm.modulo_codigo and m.activo
   where rm.rol_bel_id = any (roles_bel_de(p_perfil))
  on conflict (perfil_id, modulo_codigo) do update set revocada_en = null, motivo_revocacion = null, fecha = now();
  get diagnostics v_n = row_count;
  update perfiles set matriculado = false where id = p_perfil and matriculado;
  if found then
    insert into matriculas_historial (perfil_id, matriculado, motivo) values (p_perfil, false, 'Cuenta de prueba: no cuenta en el tablero');
  end if;
  return v_n;
end $$;
revoke execute on function preparar_cuenta_prueba from public, anon, authenticated;

create or replace function al_crear_perfil_prueba() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from cuentas_prueba where correo = lower(new.correo)) then perform preparar_cuenta_prueba(new.id); end if;
  return new;
end $$;
create trigger perfiles_cuenta_prueba after insert on perfiles for each row execute function al_crear_perfil_prueba();

-- Cuenta de prueba para la sesión del 20 de diciembre: mismos roles que los participantes nuevos
insert into cuentas_prueba (correo, motivo) values ('camilo.echeverry+sesion20@gecacreativo.com', 'sesión del 20 de diciembre')
on conflict (correo) do nothing;
insert into preasignaciones (correo, nombre, rol_bel_id, roles_bel_extra, estacion_id, compania_id, roles)
select 'camilo.echeverry+sesion20@gecacreativo.com', 'Prueba Sesión 20 dic', 'bombero', array['encargado_operativo','bombero_sh'],
       (select id from unidades where tipo='estacion' and nombre='CB1'), (select id from unidades where tipo='compania' and nombre='Compañía A'),
       array['participante']::rol_plataforma[]
on conflict (correo) do nothing;
