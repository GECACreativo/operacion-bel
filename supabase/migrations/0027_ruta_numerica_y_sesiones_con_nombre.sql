-- 0027 · Ruta en orden numérico (M00 … M11 y al final el reto integrador), nombre y descripción de las sesiones,
-- y misiones de la ruta del grupo nuevo según la sesión del 20/27 de diciembre (M00–M08 + RI). Nada se borra.

alter table sesiones add column if not exists titulo text;
alter table sesiones add column if not exists descripcion text;

create or replace function ruta_de(p_perfil uuid default null)
returns table(codigo text, orden integer, hace text, participacion text, estado text, xp integer, xp_max integer,
              asistencia boolean, cuestionario boolean, reto text, autonomia boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_p uuid := coalesce(p_perfil, auth.uid()); v_roles text[]; v_prev_ok boolean := true; r record;
        v_reto_ok boolean; v_reto_eval boolean; v_quiz_fail boolean; v_revocada boolean; v_hab boolean;
begin
  if v_p <> auth.uid() and not (ve_seguimiento() or tiene_rol('instructor') or tiene_rol('promotor_elite')) then
    raise exception 'No autorizado';
  end if;
  v_roles := roles_bel_de(v_p);
  for r in select m.codigo, m.orden,
                  string_agg(case when cardinality(v_roles) > 1 then rb.nombre || ': ' || rm.hace else rm.hace end, ' · ' order by rb.orden) as hace,
                  (select string_agg(distinct x, '' order by x) from rol_modulo rm2, regexp_split_to_table(rm2.participacion, '') x
                    where rm2.modulo_codigo = m.codigo and rm2.rol_bel_id = any (v_roles)) as participacion
             from rol_modulo rm join modulos m on m.codigo = rm.modulo_codigo join roles_bel rb on rb.id = rm.rol_bel_id
            where rm.rol_bel_id = any (v_roles) and m.activo and not excluida(v_p, m.codigo)
            group by m.codigo, m.orden
            order by case when m.codigo = 'RI' then 999 else nullif(regexp_replace(m.codigo, '\D', '', 'g'), '')::int end, m.orden loop
    codigo := r.codigo; orden := r.orden; hace := r.hace; participacion := r.participacion;
    select coalesce(sum(e.xp), 0) into xp from eventos_xp e where e.perfil_id = v_p and e.modulo_codigo = r.codigo;
    xp_max := xp_regla('asistencia', r.codigo) + xp_regla('reto', r.codigo)
            + xp_regla('cuestionario', r.codigo) + xp_regla('autonomia', r.codigo);
    asistencia := asistio(v_p, r.codigo);
    v_hab := habilitada(v_p, r.codigo);
    cuestionario := exists (select 1 from intentos i join cuestionarios c on c.id = i.cuestionario_id
                            where i.perfil_id = v_p and c.modulo_codigo = r.codigo and i.aprobado);
    v_quiz_fail := not cuestionario and exists (select 1 from intentos i join cuestionarios c on c.id = i.cuestionario_id
                            where i.perfil_id = v_p and c.modulo_codigo = r.codigo);
    v_reto_ok := exists (select 1 from evaluaciones_reto where perfil_id = v_p and modulo_codigo = r.codigo and aprobado);
    v_reto_eval := exists (select 1 from evaluaciones_reto where perfil_id = v_p and modulo_codigo = r.codigo);
    reto := case when v_reto_ok then 'aprobado' when v_reto_eval then 'no_aprobado' else 'pendiente' end;
    autonomia := exists (select 1 from evaluaciones_reto where perfil_id = v_p and modulo_codigo = r.codigo and aprobado and autonomo);

    select case when ma.via = 'convalidacion' then 'convalidada' else 'aprobada' end into estado
      from misiones_aprobadas ma where ma.perfil_id = v_p and ma.modulo_codigo = r.codigo
       and (ma.revocada_en is null or ma.via = 'convalidacion');
    v_revocada := exists (select 1 from misiones_aprobadas ma where ma.perfil_id = v_p and ma.modulo_codigo = r.codigo
                          and ma.revocada_en is not null);
    if estado is null then
      estado := case
        when v_revocada and not v_hab then 'requiere_refuerzo'
        when v_hab and (v_revocada or (v_reto_eval and not v_reto_ok) or v_quiz_fail) then 'requiere_refuerzo'
        when v_hab and cuestionario and not v_reto_ok then 'pendiente_validacion'
        when v_hab then 'en_curso'
        when v_prev_ok then 'disponible'
        else 'bloqueada' end;
    end if;
    v_prev_ok := estado in ('aprobada', 'convalidada');
    return next;
    estado := null;
  end loop;
end $$;


-- Grupo nuevo (usuarios creados desde BEL el 17-dic) y cuenta de prueba: su sesión cubre M00–M08 y el RI
insert into misiones_excluidas (perfil_id, modulo_codigo, motivo)
select p.id, x.m, 'No hace parte de la sesión del 20/27 de diciembre'
  from perfiles p
  join preasignaciones a on a.correo = lower(p.correo)
  cross join (values ('M09'), ('M10'), ('M11')) x(m)
 where a.creado_en = '2026-12-17 23:29:07.337426+00' or a.correo = 'camilo.echeverry+sesion20@gecacreativo.com'
on conflict (perfil_id, modulo_codigo) do nothing;
