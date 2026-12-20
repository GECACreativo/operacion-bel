import { supabase, urlRetorno } from '../lib/supabase'

// Gestión de usuarios: preinscripción, edición e invitaciones (solo administración).

const ok = <T,>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message)
  return r.data
}

export const ROLES_PLATAFORMA = [
  { id: 'participante', nombre: 'Participante' },
  { id: 'instructor', nombre: 'Instructor' },
  { id: 'coordinacion', nombre: 'Coordinación' },
  { id: 'promotor_elite', nombre: 'Promotor Grupo Élite' },
  { id: 'admin_formacion', nombre: 'Administración de formación' },
  { id: 'admin_tecnico', nombre: 'Administración técnica' },
] as const

export interface Usuario {
  correo: string; nombre: string; rol_bel_id: string | null; roles_bel_extra: string[]; estacion_id: string | null; compania_id: string | null
  grupo_elite: boolean; roles: string[]; clave_temporal?: boolean; perfil_id: string | null; activo: boolean; invitado_en: string | null; ultimo_ingreso: string | null
}
export type EstadoAcceso = 'preinscrito' | 'invitado' | 'activo' | 'inactivo'
export const estadoAcceso = (u: Usuario): EstadoAcceso =>
  !u.activo ? 'inactivo' : u.ultimo_ingreso ? 'activo' : u.perfil_id || u.invitado_en ? 'invitado' : 'preinscrito'

export async function listarUsuarios(): Promise<Usuario[]> {
  const [lista, extras, claves] = await Promise.all([supabase.rpc('usuarios_admin'), supabase.rpc('roles_bel_extra_admin'), supabase.rpc('claves_estado_admin')])
  const cl = new Set((ok(claves) as { correo: string; debe_cambiar_clave: boolean }[]).filter((c) => c.debe_cambiar_clave).map((c) => c.correo))
  const ex = new Map((ok(extras) as { correo: string; roles_bel_extra: string[] }[]).map((e) => [e.correo, e.roles_bel_extra ?? []]))
  return (ok(lista) as Usuario[]).map((u) => ({ ...u, roles_bel_extra: ex.get(u.correo) ?? [], clave_temporal: cl.has(u.correo) }))
}

export async function catalogos() {
  const [roles, unidades] = await Promise.all([
    supabase.from('roles_bel').select('id, nombre, familia').order('orden'),
    supabase.from('unidades').select('id, tipo, nombre').eq('activo', true).order('nombre'),
  ])
  const u = ok(unidades) as { id: string; tipo: string; nombre: string }[]
  return {
    roles: ok(roles) as { id: string; nombre: string; familia: string }[],
    estaciones: u.filter((x) => x.tipo === 'estacion'),
    companias: u.filter((x) => x.tipo === 'compania'),
  }
}

export async function guardarUsuario(u: Usuario) {
  ok(await supabase.rpc('guardar_usuario', {
    p_correo: u.correo, p_nombre: u.nombre, p_rol_bel: u.rol_bel_id, p_estacion: u.estacion_id, p_compania: u.compania_id,
    p_elite: u.grupo_elite, p_roles: u.roles.length ? u.roles : ['participante'], p_activo: u.activo,
  }))
  // Roles BEL adicionales (una persona puede tener varios roles en BEL)
  ok(await supabase.rpc('asignar_roles_bel_extra', { p_correo: u.correo, p_roles: u.roles_bel_extra.filter((r) => r !== u.rol_bel_id) }))
  // Retirar roles de plataforma que ya no tiene (RLS: solo administración)
  if (u.perfil_id) {
    const quitar = ROLES_PLATAFORMA.map((r) => r.id).filter((r) => !u.roles.includes(r))
    if (quitar.length) ok(await supabase.from('perfil_roles').delete().eq('perfil_id', u.perfil_id).in('rol', quitar))
  }
}

export async function invitar(correos: string[]) {
  const { data, error } = await supabase.functions.invoke('invitar-usuarios', { body: { correos, retorno: urlRetorno() } })
  if (error) throw new Error(error.message)
  return data.resultados as { correo: string; estado: 'invitado' | 'reenviado' | 'error'; detalle?: string }[]
}

export async function renombrarUnidad(id: string, nombre: string) {
  ok(await supabase.from('unidades').update({ nombre: nombre.trim() }).eq('id', id))
}

export interface ClaveAsignada { correo: string; nombre?: string; estado: 'creado' | 'actualizado' | 'error'; clave?: string; detalle?: string }

/** Plan B sin correo: asigna contraseñas temporales (una distinta por persona, o la misma si se indica). Se muestran una sola vez. */
/** Asigna contraseñas temporales. Envía en lotes de 40 (el servidor acepta hasta 100 por llamada). */
export async function asignarClavesTemporales(correos: string[], clave?: string, alAvanzar?: (hechos: number) => void, pedirCambio = true) {
  const todos: ClaveAsignada[] = []
  for (let i = 0; i < correos.length; i += 40) {
    const { data, error } = await supabase.functions.invoke('claves-temporales', { body: { correos: correos.slice(i, i + 40), clave: clave || null, pedir_cambio: pedirCambio } })
    if (error) throw new Error(`${error.message}${todos.length ? ` (ya se asignaron ${todos.length} antes del error)` : ''}`)
    todos.push(...(data.resultados as ClaveAsignada[]))
    alAvanzar?.(todos.length)
  }
  return todos
}

// ───────── Misiones fuera del objetivo (se ocultan de la ruta sin borrar avance) ─────────
export async function misionesExcluidas(): Promise<Map<string, string[]>> {
  const l = ok(await supabase.rpc('misiones_excluidas_admin')) as { perfil_id: string; modulos: string[] }[]
  return new Map(l.map((x) => [x.perfil_id, x.modulos]))
}
export async function excluirMisiones(perfiles: string[], modulos: string[], motivo: string) {
  return ok(await supabase.rpc('excluir_misiones', { p_perfiles: perfiles, p_modulos: modulos, p_motivo: motivo })) as number
}
export async function incluirMisiones(perfiles: string[], modulos: string[], motivo: string) {
  return ok(await supabase.rpc('incluir_misiones', { p_perfiles: perfiles, p_modulos: modulos, p_motivo: motivo })) as number
}

// ───────── Cambio masivo de roles BEL (no toca el avance: la ruta se recalcula con los roles nuevos) ─────────
export interface CambioRoles {
  principal: string | null            // null = no cambiar
  conservarAnterior: boolean          // el principal anterior pasa a ser adicional
  modoExtra: 'igual' | 'agregar' | 'quitar' | 'reemplazar'
  extras: string[]
}
export function aplicarCambio(u: Usuario, c: CambioRoles): Usuario {
  const principal = c.principal ?? u.rol_bel_id
  let extras = [...u.roles_bel_extra]
  if (c.modoExtra === 'agregar') extras = [...extras, ...c.extras]
  else if (c.modoExtra === 'quitar') extras = extras.filter((x) => !c.extras.includes(x))
  else if (c.modoExtra === 'reemplazar') extras = [...c.extras]
  if (c.conservarAnterior && c.principal && u.rol_bel_id && u.rol_bel_id !== c.principal) extras.push(u.rol_bel_id)
  extras = [...new Set(extras)].filter((x) => x !== principal)
  return { ...u, rol_bel_id: principal, roles_bel_extra: extras }
}
const igualesRoles = (a: Usuario, b: Usuario) => a.rol_bel_id === b.rol_bel_id && [...a.roles_bel_extra].sort().join() === [...b.roles_bel_extra].sort().join()
/** Aplica el cambio a cada persona (de a 4 en paralelo). Solo guarda a quien realmente cambia. */
export async function cambiarRolesMasivo(personas: Usuario[], c: CambioRoles, alAvanzar?: (hechos: number) => void) {
  const pendientes = personas.map((u) => ({ antes: u, despues: aplicarCambio(u, c) })).filter((x) => !igualesRoles(x.antes, x.despues))
  const errores: { correo: string; detalle: string }[] = []
  let hechos = 0
  for (let i = 0; i < pendientes.length; i += 4) {
    await Promise.all(pendientes.slice(i, i + 4).map(async ({ despues }) => {
      try { await guardarUsuario(despues) } catch (e) { errores.push({ correo: despues.correo, detalle: (e as Error).message }) }
      hechos++; alAvanzar?.(hechos)
    }))
  }
  return { cambiados: pendientes.length - errores.length, sinCambio: personas.length - pendientes.length, errores }
}
