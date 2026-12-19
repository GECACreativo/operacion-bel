import { supabase } from '../lib/supabase'
import { ordenarMisiones } from './modulos'
import type { Modalidad } from './types'

// Centro de control: sesiones, inscripciones y asistencia.
// Las escrituras sensibles (asistencia) pasan por funciones del servidor que validan permisos y otorgan XP.

const ok = <T,>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(traducir(r.error.message))
  return r.data
}
const traducir = (m: string) =>
  /row-level security|permission denied/i.test(m) ? 'No tienes permiso para esta acción.'
  : /fin_check|fin > inicio/i.test(m) ? 'La hora de fin debe ser posterior a la de inicio.'
  : /duplicate key.*inscripciones/i.test(m) ? 'Esa persona ya está inscrita.'
  : m

export interface SesionControl {
  id: string
  modulo_codigo: string
  /** Sesión libre: misiones adicionales a la principal. Todas se habilitan con la asistencia. */
  modulos_extra: string[]
  /** Nombre y descripción para orientar al participante (opcionales) */
  titulo: string | null
  descripcion: string | null
  modalidad: Modalidad
  inicio: string
  fin: string
  lugar: string | null
  enlace: string | null
  cupo: number | null
  estado: 'programada' | 'realizada' | 'suspendida' | 'cancelada'
  temas_abordados: string | null
  temas_pendientes: string | null
  observaciones_estado: string | null
  sesion_origen_id: string | null
  reprogramada_en_id: string | null
  instructor_id: string | null
  instructor: string | null
  inscritos: number
}

export interface Inscrito {
  perfil_id: string
  nombre: string
  correo: string
  rol: string | null
  rol_id: string | null
  compania: string | null
  presente: boolean | null // null = sin registrar
  habilitada: boolean // habilitación manual vigente de administración para la misión
  firmado_en: string | null // el participante firmó su asistencia
  reto: { aprobado: boolean; autonomo: boolean; fecha: string } | null // última evaluación del reto práctico de la misión
}

const CAMPOS = 'id, modulo_codigo, modulos_extra, titulo, descripcion, modalidad, inicio, fin, lugar, enlace, cupo, estado, temas_abordados, temas_pendientes, observaciones_estado, sesion_origen_id, reprogramada_en_id, instructor_id, instructor:instructor_id(nombre), inscripciones(count)'
const mapear = (s: any): SesionControl => ({ ...s, modulos_extra: s.modulos_extra ?? [], instructor: s.instructor?.nombre ?? null, inscritos: s.inscripciones?.[0]?.count ?? 0 })

export async function listarSesiones(soloMias: string | null): Promise<SesionControl[]> {
  let q = supabase.from('sesiones').select(CAMPOS).order('inicio', { ascending: false })
  if (soloMias) q = q.eq('instructor_id', soloMias)
  return (ok(await q) as any[]).map(mapear)
}

export async function obtenerSesion(id: string): Promise<SesionControl> {
  return mapear(ok(await supabase.from('sesiones').select(CAMPOS).eq('id', id).single()))
}

/** Todas las misiones de una sesión (principal + adicionales de una sesión libre). */
export const misionesDe = (s: Pick<SesionControl, 'modulo_codigo' | 'modulos_extra'>) => ordenarMisiones([s.modulo_codigo, ...(s.modulos_extra ?? [])])

export type NuevaSesion = Pick<SesionControl, 'modulo_codigo' | 'modulos_extra' | 'titulo' | 'descripcion' | 'modalidad' | 'inicio' | 'fin' | 'lugar' | 'enlace' | 'cupo' | 'instructor_id'>

export async function guardarSesion(datos: NuevaSesion, id?: string) {
  const q = id ? supabase.from('sesiones').update(datos).eq('id', id).select('id').single()
               : supabase.from('sesiones').insert(datos).select('id').single()
  return (ok(await q) as { id: string }).id
}

export async function cambiarEstadoSesion(id: string, estado: 'programada' | 'realizada' | 'cancelada', motivo?: string) {
  ok(await supabase.rpc('cambiar_estado_sesion', { p_sesion: id, p_estado: estado, p_motivo: motivo ?? null }))
}

/** Suspender (p. ej. por atención de una emergencia): exige temas abordados y pendientes. */
export async function suspenderSesion(id: string, abordados: string, pendientes: string, observaciones: string) {
  ok(await supabase.rpc('suspender_sesion', { p_sesion: id, p_abordados: abordados, p_pendientes: pendientes, p_observaciones: observaciones || null }))
}

/** Crea una nueva sesión enlazada a la suspendida/cancelada y traslada las inscripciones. Devuelve el id nuevo. */
export async function reprogramarSesion(id: string, inicio: string, fin: string, lugar: string, enlace: string) {
  return ok(await supabase.rpc('reprogramar_sesion', { p_sesion: id, p_inicio: inicio, p_fin: fin, p_lugar: lugar || null, p_enlace: enlace || null })) as string
}

export interface CambioEstado { estado_anterior: string | null; estado_nuevo: string; motivo: string | null; actor: string | null; fecha: string }
export async function historialSesion(id: string): Promise<CambioEstado[]> {
  return ok(await supabase.rpc('historial_sesion', { p_sesion: id })) as CambioEstado[]
}

export async function listarInstructores(): Promise<{ id: string; nombre: string }[]> {
  return ok(await supabase.rpc('instructores')) as any[]
}

export async function listarInscritos(sesionId: string, modulo: string): Promise<Inscrito[]> {
  const ins = ok(await supabase.from('inscripciones')
    .select('perfil_id, perfil:perfil_id(nombre, correo, rol_bel_id, rol:rol_bel_id(nombre), compania:compania_id(nombre))').eq('sesion_id', sesionId)) as any[]
  const asis = ok(await supabase.from('asistencias').select('perfil_id, presente, firmado_en').eq('sesion_id', sesionId)) as any[]
  const ids = ins.map((i) => i.perfil_id)
  const habs = ids.length && modulo ? ok(await supabase.from('habilitaciones').select('perfil_id').eq('modulo_codigo', modulo)
    .is('revocada_en', null).in('perfil_id', ids)) as any[] : []
  const evals = ids.length && modulo ? ok(await supabase.from('evaluaciones_reto').select('perfil_id, aprobado, autonomo, fecha')
    .eq('modulo_codigo', modulo).in('perfil_id', ids).order('fecha', { ascending: false })) as any[] : []
  return ins.map((i) => ({
    perfil_id: i.perfil_id, nombre: i.perfil?.nombre ?? '—', correo: i.perfil?.correo ?? '', rol: i.perfil?.rol?.nombre ?? null, rol_id: i.perfil?.rol_bel_id ?? null, compania: i.perfil?.compania?.nombre ?? null,
    presente: asis.find((a) => a.perfil_id === i.perfil_id)?.presente ?? null,
    habilitada: habs.some((h) => h.perfil_id === i.perfil_id),
    firmado_en: asis.find((a) => a.perfil_id === i.perfil_id)?.firmado_en ?? null,
    reto: ((e) => (e ? { aprobado: !!e.aprobado, autonomo: !!e.autonomo, fecha: e.fecha } : null))(evals.find((e) => e.perfil_id === i.perfil_id)),
  })).sort((a, b) => a.nombre.localeCompare(b.nombre))
}

/** Personas cuyo rol BEL incluye alguna de las misiones de la sesión (candidatas a inscribir). */
export interface Candidato {
  id: string; nombre: string; correo: string; rol: string; estacion: string | null; compania: string | null
  elite: boolean; matriculado: boolean; sesiones: number // sesiones en las que ya está inscrito (cualquiera)
  asistidas: string[] // misiones con asistencia válida (sesión no suspendida ni cancelada)
}

export async function candidatos(modulos: string[]): Promise<Candidato[]> {
  const roles = (ok(await supabase.from('rol_modulo').select('rol_bel_id').in('modulo_codigo', modulos)) as any[]).map((r) => r.rol_bel_id)
    .filter((v, i, a) => a.indexOf(v) === i)
  if (!roles.length) return []
  // Incluye a quienes tienen el rol como principal o como rol adicional
  const filas = ok(await supabase.from('perfiles')
    .select('id, nombre, correo, grupo_elite, matriculado, rol:rol_bel_id(nombre), estacion:estacion_id(nombre), compania:compania_id(nombre)')
    .or(`rol_bel_id.in.(${roles.join(',')}),roles_bel_extra.ov.{${roles.join(',')}}`).eq('activo', true).order('nombre').limit(5000)) as any[]
  // Cuántas sesiones tiene ya cada persona (para filtrar a quienes nunca han sido inscritos)
  const ins = ok(await supabase.from('inscripciones').select('perfil_id').limit(20000)) as { perfil_id: string }[]
  const cuenta = new Map<string, number>()
  ins.forEach((i) => cuenta.set(i.perfil_id, (cuenta.get(i.perfil_id) ?? 0) + 1))
  // Misiones en las que ya tiene asistencia válida
  const asis = ok(await supabase.from('asistencias').select('perfil_id, sesion:sesion_id(modulo_codigo, modulos_extra, estado)')
    .eq('presente', true).limit(50000)) as any[]
  const asistio = new Map<string, Set<string>>()
  asis.filter((a) => a.sesion && a.sesion.estado !== 'suspendida' && a.sesion.estado !== 'cancelada').forEach((a) => {
    const s = asistio.get(a.perfil_id) ?? new Set<string>()
    ;[a.sesion.modulo_codigo, ...(a.sesion.modulos_extra ?? [])].forEach((m: string) => s.add(m))
    asistio.set(a.perfil_id, s)
  })
  return filas.map((f) => ({ id: f.id, nombre: f.nombre, correo: f.correo, rol: f.rol?.nombre ?? '', estacion: f.estacion?.nombre ?? null,
    compania: f.compania?.nombre ?? null, elite: !!f.grupo_elite, matriculado: f.matriculado !== false, sesiones: cuenta.get(f.id) ?? 0,
    asistidas: [...(asistio.get(f.id) ?? [])] }))
}

/** Preinscritos con rol de alguna de las misiones que aún no tienen cuenta (no se pueden inscribir hasta crearla). Solo administración. */
export async function preinscritosSinCuenta(modulos: string[]): Promise<{ correo: string; nombre: string }[]> {
  const roles = (ok(await supabase.from('rol_modulo').select('rol_bel_id').in('modulo_codigo', modulos)) as any[]).map((r) => r.rol_bel_id)
    .filter((v, i, a) => a.indexOf(v) === i)
  if (!roles.length) return []
  const { data } = await supabase.from('preasignaciones').select('correo, nombre')
    .or(`rol_bel_id.in.(${roles.join(',')}),roles_bel_extra.ov.{${roles.join(',')}}`)
  const pre = (data ?? []) as { correo: string; nombre: string }[]
  if (!pre.length) return []
  const conCuenta = new Set<string>()
  for (let i = 0; i < pre.length; i += 100) {
    const lote = pre.slice(i, i + 100).map((p) => p.correo.toLowerCase())
    const { data: pf } = await supabase.from('perfiles').select('correo').in('correo', lote)
    ;(pf ?? []).forEach((x: any) => conCuenta.add(String(x.correo).toLowerCase()))
  }
  return pre.filter((p) => !conCuenta.has(p.correo.toLowerCase())).sort((a, b) => a.nombre.localeCompare(b.nombre))
}

export async function inscribir(sesionId: string, perfilIds: string[]) {
  ok(await supabase.from('inscripciones').insert(perfilIds.map((perfil_id) => ({ sesion_id: sesionId, perfil_id }))))
}

export async function retirar(sesionId: string, perfilId: string) {
  ok(await supabase.from('inscripciones').delete().eq('sesion_id', sesionId).eq('perfil_id', perfilId))
}

/** Retira varias inscripciones de una sesión (de a 200). Solo se usa con personas sin asistencia registrada. */
export async function retirarVarios(sesionId: string, perfilIds: string[]) {
  for (let i = 0; i < perfilIds.length; i += 200)
    ok(await supabase.from('inscripciones').delete().eq('sesion_id', sesionId).in('perfil_id', perfilIds.slice(i, i + 200)))
}

export async function registrarAsistencia(sesionId: string, perfilId: string, presente: boolean, motivo?: string) {
  ok(await supabase.rpc('registrar_asistencia', {
    p_sesion: sesionId, p_perfil: perfilId, p_presente: presente, p_mecanismo: 'instructor', p_motivo: motivo ?? null,
  }))
}

/** Habilitación manual (solo administración): permite cuestionario y reto sin asistencia válida. No da XP de asistencia. */
export async function habilitarActividades(perfilId: string, modulo: string, motivo: string) {
  ok(await supabase.rpc('habilitar_actividades', { p_perfil: perfilId, p_modulo: modulo, p_motivo: motivo }))
}
export async function quitarHabilitacion(perfilId: string, modulo: string, motivo: string) {
  ok(await supabase.rpc('quitar_habilitacion', { p_perfil: perfilId, p_modulo: modulo, p_motivo: motivo }))
}

/** Elimina una sesión (solo administración): inscripciones, asistencias e historial incluidos. Queda copia en auditoría. */
export async function eliminarSesion(id: string, motivo: string) {
  ok(await supabase.rpc('eliminar_sesion', { p_sesion: id, p_motivo: motivo }))
}
