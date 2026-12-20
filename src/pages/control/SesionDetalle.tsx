import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  candidatos, type Candidato, cambiarEstadoSesion, misionesDe, preinscritosSinCuenta, habilitarActividades, eliminarSesion, historialSesion, quitarHabilitacion, inscribir, listarInscritos, obtenerSesion, registrarAsistencia, reprogramarSesion, retirar, retirarVarios,
  suspenderSesion, type CambioEstado, type Inscrito, type SesionControl,
} from '../../data/control'
import { MODULOS } from '../../data/modulos'
import { useEstado } from '../../estado'
import { fmtFecha } from '../MiOperacion'
import { DescargasAsistencia, FormularioSesion, aLocal } from './Sesiones'
import { IconoAtras, IconoCheck } from '../../components/Iconos'
import { criteriosPara, evaluarReto, ultimaEvaluacion, type Criterio, type EvaluacionPrevia } from '../../data/evaluacion'

function EvaluarReto({ i, modulo, alGuardar }: { i: Inscrito; modulo: string; alGuardar: () => void }) {
  const [criterios, setCriterios] = useState<Criterio[] | null>(null)
  const [previa, setPrevia] = useState<EvaluacionPrevia | null>(null)
  const [marcas, setMarcas] = useState<Record<string, boolean>>({})
  const [autonomo, setAutonomo] = useState(false)
  const [obs, setObs] = useState('')
  const [estado, setEstado] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    criteriosPara(modulo, i.perfil_id).then(setCriterios).catch((e) => setEstado({ tipo: 'error', texto: e.message }))
    ultimaEvaluacion(i.perfil_id, modulo).then(setPrevia).catch(() => {})
  }, [modulo, i.perfil_id])

  if (!criterios) return <p role="status" className="mt-3 text-sm">Cargando criterios…</p>
  if (!criterios.length) return <p className="mt-3 rounded-xl bg-[#efefed] p-3 text-sm">Esta misión aún no tiene criterios para los roles de {i.nombre}.</p>

  const varios = new Set(criterios.map((c) => c.rol_bel_id).filter(Boolean)).size > 1
  const criticosFallan = criterios.some((c) => c.critico && !marcas[c.id])
  const cumplidos = criterios.filter((c) => marcas[c.id]).length

  const guardar = async () => {
    setGuardando(true); setEstado(null)
    try {
      const r = await evaluarReto(i.perfil_id, modulo, Object.fromEntries(criterios.map((c) => [c.id, !!marcas[c.id]])), autonomo, obs)
      setEstado(r.aprobado
        ? { tipo: 'ok', texto: `Reto aprobado (${r.cumplidos}/${r.total}). Se otorgó la XP${autonomo ? ', incluida la de autonomía' : ''}.` }
        : { tipo: 'error', texto: r.critico_fallido ? 'No aprobado: hay un criterio crítico sin cumplir. Queda en «requiere refuerzo».' : `No aprobado: ${r.cumplidos} de ${r.total} criterios.` })
      setPrevia(await ultimaEvaluacion(i.perfil_id, modulo))
      alGuardar()
    } catch (e) { setEstado({ tipo: 'error', texto: (e as Error).message }) }
    setGuardando(false)
  }

  return (
    <div className="mt-3 rounded-2xl border border-dagrd-navy/10 bg-[#f7f7f5] p-4">
      <p className="text-sm font-bold">Reto práctico · {i.rol ?? 'sin rol'}</p>
      {previa && (
        <p className={`mt-1 text-xs font-bold ${previa.aprobado ? 'text-dagrd-petroleo' : 'text-orange-700'}`}>
          Última evaluación: {previa.aprobado ? 'aprobado' : 'no aprobado'}{previa.autonomo ? ' · autónomo' : ''} · {new Date(previa.fecha).toLocaleDateString('es-CO')}
        </p>
      )}
      <ul className="mt-3 space-y-2">
        {criterios.map((c) => (
          <li key={c.id}>
            <label className="flex cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#00394b]" checked={!!marcas[c.id]}
                onChange={(e) => setMarcas({ ...marcas, [c.id]: e.target.checked })} />
              <span>{c.descripcion}{varios && c.rol && <span className="ml-2 rounded-pill bg-dagrd-azul/10 px-2 py-0.5 text-[10px] font-bold text-dagrd-azul">{c.rol}</span>}{c.critico && <span className="ml-2 rounded-pill bg-red-100 px-2 py-0.5 text-[10px] font-black uppercase text-red-800">Crítico</span>}</span>
            </label>
          </li>
        ))}
      </ul>
      <label className="mt-4 flex cursor-pointer items-center gap-3 text-sm font-bold">
        <input type="checkbox" className="h-5 w-5 accent-[#00394b]" checked={autonomo} onChange={(e) => setAutonomo(e.target.checked)} />
        Lo hizo sin ayuda (autonomía)
      </label>
      <label className="mt-3 block text-sm"><span className="font-bold">Observaciones (opcional)</span>
        <textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} className="mt-1 block w-full rounded-xl border border-dagrd-navy/20 bg-white p-2" />
      </label>
      <p className="mt-3 text-xs text-dagrd-navy/70">{cumplidos} de {criterios.length} cumplidos{criticosFallan ? ' · falta al menos un criterio crítico' : ''}</p>
      {estado && <p role={estado.tipo === 'error' ? 'alert' : 'status'} className={`mt-2 rounded-xl p-3 text-sm ${estado.tipo === 'ok' ? 'bg-dagrd-petroleo/10 text-dagrd-petroleo' : 'bg-orange-50 text-orange-900'}`}>{estado.texto}</p>}
      <button onClick={guardar} disabled={guardando} className="boton-secundario mt-3">{guardando ? 'Guardando…' : 'Guardar evaluación'}</button>
    </div>
  )
}

function FilaAsistencia({ i, sesion, modulo, alCambiar, puedeRetirar }: {
  i: Inscrito; sesion: SesionControl; modulo: string; alCambiar: () => void; puedeRetirar: boolean
}) {
  const { perfil, esGestor, recargar } = useEstado()
  const [corrigiendo, setCorrigiendo] = useState<boolean | null>(null) // valor nuevo pendiente de motivo
  const [motivo, setMotivo] = useState('')
  const [evaluando, setEvaluando] = useState(false)
  const [habilitando, setHabilitando] = useState(false)
  const [motivoHab, setMotivoHab] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const esPropia = i.perfil_id === perfil?.id
  const bloqueada = sesion.estado === 'cancelada' || (esPropia && !esGestor)
  const asistenciaCuenta = i.presente === true && (sesion.estado === 'programada' || sesion.estado === 'realizada')

  const cambiarHabilitacion = async (e: FormEvent) => {
    e.preventDefault(); if (!motivoHab.trim()) return
    setOcupado(true); setError(null)
    try {
      if (i.habilitada) await quitarHabilitacion(i.perfil_id, modulo, motivoHab.trim())
      else await habilitarActividades(i.perfil_id, modulo, motivoHab.trim())
      setHabilitando(false); setMotivoHab(''); alCambiar()
    } catch (err) { setError((err as Error).message) }
    setOcupado(false)
  }

  const marcar = async (presente: boolean, m?: string) => {
    if (i.presente !== null && i.presente !== presente && !m) { setCorrigiendo(presente); return }
    setOcupado(true); setError(null)
    try {
      await registrarAsistencia(sesion.id, i.perfil_id, presente, m)
      setCorrigiendo(null); setMotivo('')
      alCambiar()
      if (esPropia) recargar()
    } catch (e) { setError((e as Error).message) }
    setOcupado(false)
  }

  const btn = (activo: boolean, color: string) =>
    `min-h-[40px] rounded-pill px-4 text-sm font-bold transition-colors ${activo ? color : 'bg-[#efefed] text-dagrd-navy hover:bg-dagrd-gris/60'}`

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-bold">{i.nombre}{esPropia && <span className="ml-2 text-xs font-medium text-dagrd-navy/60">(tú)</span>}</p>
          <p className="truncate text-xs text-dagrd-navy/60">{i.rol ?? 'Sin rol BEL'} · {i.correo}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Asistencia de ${i.nombre}`}>
          <button disabled={ocupado || bloqueada} aria-pressed={i.presente === true} onClick={() => marcar(true)}
            className={btn(i.presente === true, 'bg-dagrd-petroleo text-white')}>
            {i.presente === true && <IconoCheck className="mr-1 inline h-4 w-4" />}Asistió
          </button>
          <button disabled={ocupado || bloqueada} aria-pressed={i.presente === false} onClick={() => marcar(false)}
            className={btn(i.presente === false, 'bg-orange-100 text-orange-800')}>No asistió</button>
          {!esPropia && (asistenciaCuenta || i.habilitada) && (
            <button onClick={() => setEvaluando(!evaluando)} aria-expanded={evaluando}
              className="min-h-[40px] rounded-pill border border-dagrd-navy/20 px-4 text-sm font-bold hover:bg-[#efefed]">
              {evaluando ? 'Cerrar reto' : `${i.reto ? 'Volver a evaluar' : 'Evaluar reto'}${misionesDe(sesion).length > 1 ? ` ${modulo}` : ''}`}
            </button>
          )}
          {esGestor && !asistenciaCuenta && (
            <button onClick={() => setHabilitando(!habilitando)} aria-expanded={habilitando}
              className={`min-h-[40px] rounded-pill px-4 text-sm font-bold ${i.habilitada ? 'border border-dagrd-navy/20 hover:bg-[#efefed]' : 'bg-dagrd-amarillo text-dagrd-navy hover:bg-dagrd-amarillo/80'}`}>
              {i.habilitada ? 'Quitar habilitación' : misionesDe(sesion).length > 1 ? `Habilitar ${modulo}` : 'Habilitar actividades'}
            </button>
          )}
          {puedeRetirar && i.presente === null && !i.habilitada && (
            <button disabled={ocupado} onClick={async () => { await retirar(sesion.id, i.perfil_id); alCambiar() }}
              className="min-h-[40px] rounded-pill px-3 text-xs font-bold text-dagrd-navy/60 underline-offset-2 hover:underline">Retirar</button>
          )}
        </div>
      </div>
      {i.reto && (
        <p className={`mt-1 inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-xs font-bold ${i.reto.aprobado ? 'bg-dagrd-petroleo text-white' : 'bg-orange-100 text-orange-900'}`}>
          <IconoCheck className="h-3.5 w-3.5" /> Reto evaluado{misionesDe(sesion).length > 1 ? ` (${modulo})` : ''} · {i.reto.aprobado ? `aprobado${i.reto.autonomo ? ' · autónomo' : ''}` : 'no aprobado'} · {new Date(i.reto.fecha).toLocaleDateString('es-CO')}
        </p>
      )}
      {i.presente === true && (i.firmado_en
        ? <p className="mt-1 text-xs font-bold text-dagrd-petroleo">✓ Firmó su asistencia · {new Date(i.firmado_en).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}</p>
        : <p className="mt-1 text-xs text-dagrd-navy/60">Pendiente de firma: la persona firma desde su cuenta en Operación BEL.</p>)}
      {i.habilitada && <p className="mt-1 text-xs font-bold text-dagrd-azul">Actividades de {modulo} habilitadas manualmente por administración.</p>}
      {habilitando && (
        <form onSubmit={cambiarHabilitacion} className="mt-3 rounded-2xl bg-dagrd-amarillo/20 p-3">
          <label className="block text-sm"><span className="font-bold">{i.habilitada ? 'Motivo para quitar la habilitación' : 'Motivo de la habilitación manual'}</span>
            <span className="block text-xs text-dagrd-navy/70">
              {i.habilitada ? 'Si no tiene asistencia válida, la misión vuelve a quedar sin habilitar.'
                : 'Permite responder el cuestionario y evaluar el reto de esta misión sin asistencia válida. No otorga la XP de asistencia. Queda en la auditoría.'}
            </span>
            <input autoFocus required value={motivoHab} onChange={(e) => setMotivoHab(e.target.value)}
              className="mt-2 block min-h-[40px] w-full rounded-xl border border-dagrd-navy/20 bg-white px-3" placeholder="Ej.: sesión suspendida por emergencia; completó los temas con el instructor" />
          </label>
          <div className="mt-2 flex gap-2">
            <button type="submit" disabled={ocupado} className="boton-secundario min-h-[36px]">Confirmar</button>
            <button type="button" onClick={() => { setHabilitando(false); setMotivoHab('') }} className="boton-fantasma min-h-[36px]">Cancelar</button>
          </div>
        </form>
      )}
      {esPropia && !esGestor && <p className="mt-1 text-xs text-dagrd-navy/60">Tu propia asistencia la registra otro instructor.</p>}
      {corrigiendo !== null && (
        <form onSubmit={(e) => { e.preventDefault(); if (motivo.trim()) marcar(corrigiendo, motivo.trim()) }}
          className="mt-3 rounded-2xl bg-dagrd-amarillo/20 p-3">
          <label className="block text-sm"><span className="font-bold">Motivo de la corrección</span>
            <span className="block text-xs text-dagrd-navy/70">Queda en la auditoría. {corrigiendo === false && 'Si la misión ya estaba aprobada, volverá a «requiere refuerzo».'}</span>
            <input autoFocus required value={motivo} onChange={(e) => setMotivo(e.target.value)}
              className="mt-2 block min-h-[40px] w-full rounded-xl border border-dagrd-navy/20 bg-white px-3" placeholder="Ej.: se registró por error" />
          </label>
          <div className="mt-2 flex gap-2">
            <button type="submit" disabled={ocupado} className="boton-secundario min-h-[36px]">Confirmar corrección</button>
            <button type="button" onClick={() => { setCorrigiendo(null); setMotivo('') }} className="boton-fantasma min-h-[36px]">Cancelar</button>
          </div>
        </form>
      )}
      {evaluando && <EvaluarReto key={modulo} i={i} modulo={modulo} alGuardar={alCambiar} />}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </li>
  )
}

// Asistencia masiva: marca «Asistió» o «No asistió» a varias personas. Cambiar un registro ya hecho exige motivo (queda en la auditoría).
function AsistenciaMasiva({ sesion, inscritos, alTerminar }: { sesion: SesionControl; inscritos: Inscrito[]; alTerminar: () => void }) {
  const { perfil, esGestor, recargar } = useEstado()
  const [abierto, setAbierto] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [fi, setFi] = useState({ estado: 'pend' as 'pend' | 'si' | 'no' | '', rol: '', compania: '' })
  const [pegar, setPegar] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ ok: boolean; t: string } | null>(null)
  const [elegidos, setElegidos] = useState<string[]>([])
  const [motivo, setMotivo] = useState('')
  const [trabajando, setTrabajando] = useState<{ hechos: number; total: number } | null>(null)
  if (sesion.estado === 'cancelada' || !inscritos.length) return null
  const marcables = inscritos.filter((i) => esGestor || i.perfil_id !== perfil?.id) // la propia asistencia la registra otro instructor
  const q = busqueda.trim().toLowerCase()
  const est = (i: Inscrito) => (i.presente === null ? 'pend' : i.presente ? 'si' : 'no')
  const filtrados = marcables.filter((i) => (!q || `${i.nombre} ${i.correo} ${i.rol ?? ''}`.toLowerCase().includes(q))
    && (!fi.estado || est(i) === fi.estado) && (!fi.rol || (i.rol ?? 'Sin rol BEL') === fi.rol) && (!fi.compania || (i.compania ?? 'Sin compañía') === fi.compania))
  const opciones = (f: (i: Inscrito) => string) => [...new Set(marcables.map(f))].sort()
  const todosVisibles = filtrados.length > 0 && filtrados.every((i) => elegidos.includes(i.perfil_id))
  const marcarVisibles = (si: boolean) => setElegidos(si ? [...new Set([...elegidos, ...filtrados.map((i) => i.perfil_id)])] : elegidos.filter((id) => !filtrados.some((i) => i.perfil_id === id)))
  const aplicarPegado = () => {
    const correos = (pegar ?? '').toLowerCase().match(/[^\s,;<>]+@[^\s,;<>]+/g) ?? []
    const porCorreo = new Map(marcables.map((i) => [i.correo.toLowerCase(), i.perfil_id]))
    const hallados = correos.map((c) => porCorreo.get(c)).filter(Boolean) as string[]
    setElegidos([...new Set([...elegidos, ...hallados])])
    const ignorados = correos.length - hallados.length
    setAviso({ ok: true, t: `${hallados.length} ${hallados.length === 1 ? 'persona seleccionada' : 'personas seleccionadas'}${ignorados ? `; ${ignorados} correos no están inscritos en esta sesión` : ''}.` })
    setPegar(null)
  }
  const sel = marcables.filter((i) => elegidos.includes(i.perfil_id))
  const cambian = (presente: boolean) => sel.filter((i) => i.presente !== null && i.presente !== presente)
  const marcar = async (presente: boolean) => {
    setAviso(null)
    const objetivo = sel.filter((i) => i.presente !== presente) // quienes ya tienen ese valor no se tocan
    if (!objetivo.length) return setAviso({ ok: false, t: `Todas las personas seleccionadas ya tienen «${presente ? 'Asistió' : 'No asistió'}».` })
    const corr = cambian(presente)
    if (corr.length && !motivo.trim()) return setAviso({ ok: false, t: `${corr.length} ${corr.length === 1 ? 'persona ya tenía' : 'personas ya tenían'} la asistencia registrada al contrario. Escribe el motivo de la corrección.` })
    if (!window.confirm(`¿Marcar «${presente ? 'Asistió' : 'No asistió'}» a ${objetivo.length} ${objetivo.length === 1 ? 'persona' : 'personas'}?${corr.length ? ` ${corr.length} son correcciones.` : ''}`)) return
    const errores: string[] = []
    let hechos = 0
    setTrabajando({ hechos: 0, total: objetivo.length })
    for (let k = 0; k < objetivo.length; k += 4) {
      await Promise.all(objetivo.slice(k, k + 4).map(async (i) => {
        try { await registrarAsistencia(sesion.id, i.perfil_id, presente, i.presente !== null ? motivo.trim() : undefined) }
        catch (e) { errores.push(`${i.nombre} (${(e as Error).message})`) }
        hechos++; setTrabajando({ hechos, total: objetivo.length })
      }))
    }
    setTrabajando(null)
    setAviso({ ok: !errores.length, t: `Listo: ${objetivo.length - errores.length} ${objetivo.length - errores.length === 1 ? 'persona marcada' : 'personas marcadas'} con «${presente ? 'Asistió' : 'No asistió'}».${errores.length ? ` ${errores.length} con error: ${errores.join('; ')}` : ''}` })
    setElegidos([]); setMotivo(''); alTerminar()
    if (objetivo.some((i) => i.perfil_id === perfil?.id)) recargar()
  }
  const caja = 'min-h-[40px] w-full rounded-xl border border-dagrd-navy/20 bg-white px-2 text-sm'
  const correcciones = Math.max(cambian(true).length, cambian(false).length)
  return (
    <div className="mt-3 rounded-2xl border-2 border-dagrd-navy/10 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold">Marcar asistencia a varias personas</p>
        <button type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto} className="text-sm font-bold text-dagrd-azul hover:underline">{abierto ? 'Cerrar' : 'Abrir'}</button>
      </div>
      {aviso && !abierto && <p role="status" className="mt-2 rounded-xl bg-dagrd-petroleo/10 p-2 text-xs font-bold text-dagrd-petroleo">{aviso.t}</p>}
      {abierto && (
        <>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <select className={caja} value={fi.estado} onChange={(e) => setFi({ ...fi, estado: e.target.value as typeof fi.estado })} aria-label="Filtrar por asistencia">
              <option value="pend">Sin registrar</option><option value="si">Asistió</option><option value="no">No asistió</option><option value="">Todos</option>
            </select>
            <select className={caja} value={fi.compania} onChange={(e) => setFi({ ...fi, compania: e.target.value })} aria-label="Filtrar por compañía">
              <option value="">Todas las compañías</option>{opciones((i) => i.compania ?? 'Sin compañía').map((o) => <option key={o}>{o}</option>)}
            </select>
            <select className={caja} value={fi.rol} onChange={(e) => setFi({ ...fi, rol: e.target.value })} aria-label="Filtrar por rol principal">
              <option value="">Todos los roles</option>{opciones((i) => i.rol ?? 'Sin rol BEL').map((o) => <option key={o}>{o}</option>)}
            </select>
            <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre, correo o rol" aria-label="Buscar inscritos" className={`${caja} px-3 sm:col-span-3`} />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
            {filtrados.length > 0 ? (
              <label className="flex min-h-[40px] cursor-pointer items-center gap-2 font-bold">
                <input type="checkbox" className="h-5 w-5 accent-[#00394b]" checked={todosVisibles} onChange={(e) => marcarVisibles(e.target.checked)} />
                Seleccionar los {filtrados.length} que se ven
              </label>
            ) : <span />}
            <button type="button" onClick={() => { setPegar(pegar === null ? '' : null); setAviso(null) }} className="font-bold text-dagrd-azul hover:underline">
              {pegar === null ? 'Pegar lista de correos' : 'Cerrar'}</button>
          </div>
          {pegar !== null && (
            <div className="mt-2 rounded-2xl bg-[#f7f7f5] p-3">
              <label className="text-xs font-bold">Pega los correos (de Excel, un correo por línea o separados por comas)
                <textarea value={pegar} onChange={(e) => setPegar(e.target.value)} rows={4} className="mt-1 block w-full rounded-xl border border-dagrd-navy/20 bg-white p-2 text-sm" />
              </label>
              <button type="button" onClick={aplicarPegado} disabled={!pegar.trim()} className="boton-secundario mt-2 min-h-[36px]">Seleccionar estos correos</button>
            </div>
          )}
          {filtrados.length === 0 && <p className="mt-2 text-sm text-dagrd-navy/70">Nadie cumple estos filtros.</p>}
          <ul className="mt-2 max-h-72 divide-y divide-dagrd-navy/10 overflow-y-auto">
            {filtrados.map((i) => (
              <li key={i.perfil_id}>
                <label className="flex min-h-[44px] cursor-pointer items-center gap-3 py-1.5">
                  <input type="checkbox" className="h-5 w-5 accent-[#00394b]" checked={elegidos.includes(i.perfil_id)}
                    onChange={(e) => setElegidos(e.target.checked ? [...elegidos, i.perfil_id] : elegidos.filter((x) => x !== i.perfil_id))} />
                  <span className="min-w-0 flex-1"><span className="block text-sm font-bold">{i.nombre}</span>
                    <span className="block truncate text-xs text-dagrd-navy/60">{i.rol ?? 'Sin rol BEL'}{i.compania ? ` · ${i.compania}` : ''} · {i.correo}</span></span>
                  <span className={`rounded-pill px-2 py-0.5 text-[11px] font-bold ${i.presente === null ? 'bg-[#efefed]' : i.presente ? 'bg-dagrd-petroleo text-white' : 'bg-orange-100 text-orange-800'}`}>
                    {i.presente === null ? 'Sin registrar' : i.presente ? 'Asistió' : 'No asistió'}</span>
                </label>
              </li>
            ))}
          </ul>
          {correcciones > 0 && (
            <label className="mt-2 block text-sm"><span className="font-bold">Motivo de la corrección</span>
              <span className="block text-xs text-dagrd-navy/70">Algunas personas seleccionadas ya tienen asistencia registrada. Si cambias su valor, el motivo queda en la auditoría.</span>
              <input value={motivo} onChange={(e) => setMotivo(e.target.value)} className={`${caja} mt-1 px-3`} placeholder="Ej.: se registró por error" />
            </label>
          )}
          {aviso && <p role={aviso.ok ? 'status' : 'alert'} className={`mt-2 rounded-xl p-2 text-sm ${aviso.ok ? 'bg-dagrd-petroleo/10 text-dagrd-petroleo' : 'bg-red-50 text-red-800'}`}>{aviso.t}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button onClick={() => marcar(true)} disabled={!sel.length || !!trabajando} className="min-h-[40px] rounded-pill bg-dagrd-petroleo px-4 text-sm font-bold text-white disabled:opacity-50">
              Asistió ({sel.length})</button>
            <button onClick={() => marcar(false)} disabled={!sel.length || !!trabajando} className="min-h-[40px] rounded-pill bg-orange-100 px-4 text-sm font-bold text-orange-800 disabled:opacity-50">
              No asistió ({sel.length})</button>
            {trabajando && <span role="status" className="text-sm font-bold">Guardando… {trabajando.hechos} de {trabajando.total}</span>}
          </div>
        </>
      )}
    </div>
  )
}

function Inscribir({ sesion, inscritos, alInscribir }: { sesion: SesionControl; inscritos: Inscrito[]; alInscribir: () => void }) {
  const [lista, setLista] = useState<Candidato[] | null>(null)
  const [busqueda, setBusqueda] = useState('')
  // Filtros: por defecto, quienes aún no tienen asistencia a alguna de las misiones de esta sesión (nuevos y ausentes)
  const [fi, setFi] = useState({ historial: 'pendientes' as 'pendientes' | 'nuevos' | 'ausentes' | 'con' | '', compania: '', estacion: '', rol: '', elite: '' as '' | 'si' | 'no' })
  const [pegar, setPegar] = useState<string | null>(null)
  const [avisoPegar, setAvisoPegar] = useState<string | null>(null)
  const [elegidos, setElegidos] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const misiones = misionesDe(sesion)
  const [sinCuenta, setSinCuenta] = useState<{ correo: string; nombre: string }[]>([])
  useEffect(() => {
    candidatos(misiones).then(setLista).catch((e) => setError(e.message))
    preinscritosSinCuenta(misiones).then(setSinCuenta).catch(() => setSinCuenta([]))
  }, [misiones.join()]) // eslint-disable-line react-hooks/exhaustive-deps

  const ya = new Set(inscritos.map((i) => i.perfil_id))
  const q = busqueda.trim().toLowerCase()
  const disponibles = (lista ?? []).filter((p) => !ya.has(p.id) && p.matriculado)
  const falta = (p: Candidato) => misiones.filter((m) => !p.asistidas.includes(m))
  const filtrados = disponibles.filter((p) => (!q || `${p.nombre} ${p.correo} ${p.rol}`.toLowerCase().includes(q))
    && (fi.historial !== 'pendientes' || falta(p).length > 0)
    && (fi.historial !== 'nuevos' || p.sesiones === 0) && (fi.historial !== 'con' || p.sesiones > 0)
    && (fi.historial !== 'ausentes' || (p.sesiones > 0 && falta(p).length > 0))
    && (!fi.compania || (p.compania ?? 'Sin compañía') === fi.compania) && (!fi.estacion || (p.estacion ?? 'Sin estación') === fi.estacion)
    && (!fi.rol || p.rol === fi.rol) && (!fi.elite || (fi.elite === 'si') === p.elite))
  const opciones = (k: 'compania' | 'estacion' | 'rol', vacio: string) => [...new Set(disponibles.map((p) => p[k] ?? vacio))].sort()
  const todosVisibles = filtrados.length > 0 && filtrados.every((p) => elegidos.includes(p.id))
  const marcarVisibles = (si: boolean) => setElegidos(si ? [...new Set([...elegidos, ...filtrados.map((p) => p.id)])] : elegidos.filter((id) => !filtrados.some((p) => p.id === id)))
  const aplicarPegado = () => {
    const correos = (pegar ?? '').toLowerCase().match(/[^\s,;<>]+@[^\s,;<>]+/g) ?? []
    const porCorreo = new Map(disponibles.map((p) => [p.correo.toLowerCase(), p.id]))
    const hallados = correos.map((c) => porCorreo.get(c)).filter(Boolean) as string[]
    setElegidos([...new Set([...elegidos, ...hallados])])
    const ignorados = correos.length - hallados.length
    setAvisoPegar(`${hallados.length} ${hallados.length === 1 ? 'persona seleccionada' : 'personas seleccionadas'}${ignorados ? `; ${ignorados} correos no se encontraron o ya están inscritos` : ''}.`)
    setPegar(null)
  }
  const sel = 'min-h-[40px] w-full rounded-xl border border-dagrd-navy/20 bg-white px-2 text-sm'
  const libres = sesion.cupo ? Math.max(0, sesion.cupo - inscritos.length) : Infinity

  const guardar = async () => {
    setError(null)
    if (elegidos.length > libres) return setError(`Solo quedan ${libres} cupos.`)
    try {
      for (let i = 0; i < elegidos.length; i += 200) await inscribir(sesion.id, elegidos.slice(i, i + 200))
      setElegidos([]); setAvisoPegar(null); alInscribir()
    } catch (e) { setError((e as Error).message) }
  }

  return (
    <section className="tarjeta p-6" aria-labelledby="t-inscribir">
      <h2 id="t-inscribir" className="text-xl font-black">Inscribir participantes</h2>
      <p className="mt-1 text-sm text-dagrd-navy/70">Solo aparecen personas cuyo rol BEL incluye {misiones.length > 1 ? `alguna de las misiones (${misiones.join(', ')})` : sesion.modulo_codigo}.</p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <label className="text-xs font-bold sm:col-span-2">¿A quiénes mostrar?
          <select className={`${sel} mt-1`} value={fi.historial} onChange={(e) => setFi({ ...fi, historial: e.target.value as typeof fi.historial })}>
            <option value="pendientes">Les falta asistir a estas misiones (nuevos y ausentes)</option>
            <option value="nuevos">Nuevos: nunca inscritos en una sesión</option>
            <option value="ausentes">Inscritos antes que no asistieron a estas misiones</option>
            <option value="con">Ya han estado en otras sesiones</option>
            <option value="">Todos</option>
          </select>
        </label>
        <label className="text-xs font-bold">Compañía
          <select className={`${sel} mt-1`} value={fi.compania} onChange={(e) => setFi({ ...fi, compania: e.target.value })}>
            <option value="">Todas</option>{opciones('compania', 'Sin compañía').map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold">Estación
          <select className={`${sel} mt-1`} value={fi.estacion} onChange={(e) => setFi({ ...fi, estacion: e.target.value })}>
            <option value="">Todas</option>{opciones('estacion', 'Sin estación').map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold">Rol principal
          <select className={`${sel} mt-1`} value={fi.rol} onChange={(e) => setFi({ ...fi, rol: e.target.value })}>
            <option value="">Todos</option>{opciones('rol', '—').map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold">Grupo Élite
          <select className={`${sel} mt-1`} value={fi.elite} onChange={(e) => setFi({ ...fi, elite: e.target.value as typeof fi.elite })}>
            <option value="">Todos</option><option value="si">Solo Grupo Élite</option><option value="no">Sin Grupo Élite</option>
          </select>
        </label>
      </div>
      <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre, correo o rol"
        aria-label="Buscar participantes" className="mt-2 block min-h-[44px] w-full rounded-xl border border-dagrd-navy/20 px-3 text-sm" />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        {filtrados.length > 0 ? (
          <label className="flex min-h-[40px] cursor-pointer items-center gap-2 font-bold">
            <input type="checkbox" className="h-5 w-5 accent-[#00394b]" checked={todosVisibles} onChange={(e) => marcarVisibles(e.target.checked)} />
            Seleccionar los {filtrados.length} que se ven
          </label>
        ) : <span />}
        <button type="button" onClick={() => { setPegar(pegar === null ? '' : null); setAvisoPegar(null) }} className="font-bold text-dagrd-azul hover:underline">
          {pegar === null ? 'Pegar lista de correos' : 'Cerrar'}</button>
      </div>
      {pegar !== null && (
        <div className="mt-2 rounded-2xl bg-[#f7f7f5] p-3">
          <label className="text-xs font-bold">Pega los correos (de Excel, un correo por línea o separados por comas)
            <textarea value={pegar} onChange={(e) => setPegar(e.target.value)} rows={4} className="mt-1 block w-full rounded-xl border border-dagrd-navy/20 bg-white p-2 text-sm" />
          </label>
          <button type="button" onClick={aplicarPegado} disabled={!pegar.trim()} className="boton-secundario mt-2 min-h-[36px]">Seleccionar estos correos</button>
        </div>
      )}
      {avisoPegar && <p role="status" className="mt-2 rounded-xl bg-dagrd-petroleo/10 p-2 text-xs font-bold text-dagrd-petroleo">{avisoPegar}</p>}
      {lista === null && !error && <p role="status" className="mt-3 text-sm">Cargando…</p>}
      {lista !== null && filtrados.length === 0 && (
        <p className="mt-3 text-sm text-dagrd-navy/70">{lista.length === 0 ? 'Todavía no hay personas registradas con un rol que incluya esta misión.' : disponibles.length ? 'Nadie cumple estos filtros. Prueba con «Todos».' : 'No hay más personas para inscribir.'}</p>
      )}
      <ul className="mt-3 max-h-80 divide-y divide-dagrd-navy/10 overflow-y-auto">
        {filtrados.map((p) => (
          <li key={p.id}>
            <label className="flex min-h-[48px] cursor-pointer items-center gap-3 py-2">
              <input type="checkbox" className="h-5 w-5 accent-[#00394b]" checked={elegidos.includes(p.id)}
                onChange={(e) => setElegidos(e.target.checked ? [...elegidos, p.id] : elegidos.filter((x) => x !== p.id))} />
              <span className="min-w-0"><span className="block text-sm font-bold">{p.nombre}</span>
                <span className="block truncate text-xs text-dagrd-navy/60">{p.rol} · {[p.estacion, p.compania].filter(Boolean).join(' · ') || 'sin estación'} · {p.correo}</span>
                {p.sesiones > 0 && <span className="text-[11px] text-dagrd-navy/50">Ya en {p.sesiones} {p.sesiones === 1 ? 'sesión' : 'sesiones'}{falta(p).length === 0 ? ' · ya asistió a todas estas misiones' : falta(p).length < misiones.length ? ` · le falta asistir a ${falta(p).join(', ')}` : ' · sin asistencia a estas misiones'}</span>}
                {p.elite && <span className="ml-1 rounded-pill bg-dagrd-amarillo px-1.5 text-[10px] font-black">ÉLITE</span>}</span>
            </label>
          </li>
        ))}
      </ul>
      {sinCuenta.filter((p) => !q || `${p.nombre} ${p.correo}`.toLowerCase().includes(q)).length > 0 && (
        <div className="mt-4 rounded-2xl border border-dagrd-amarillo bg-dagrd-amarillo/15 p-3 text-sm">
          <p className="font-bold">Preinscritos sin cuenta ({sinCuenta.length})</p>
          <p className="mt-1 text-xs text-dagrd-navy/75">Todavía no han activado su cuenta, por eso no se pueden inscribir. Asígnales una contraseña temporal en <Link to="/control/usuarios" className="font-bold text-dagrd-azul underline">Control › Usuarios</Link> y aparecerán en esta lista.</p>
          <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
            {sinCuenta.filter((p) => !q || `${p.nombre} ${p.correo}`.toLowerCase().includes(q)).map((p) => (
              <li key={p.correo} className="text-xs"><span className="font-bold">{p.nombre}</span> · {p.correo}</li>
            ))}
          </ul>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <button onClick={guardar} disabled={!elegidos.length} className="boton-primario mt-4">
        Inscribir {elegidos.length || ''} {elegidos.length === 1 ? 'persona' : 'personas'}
      </button>
    </section>
  )
}

// Retiro masivo: solo personas sin asistencia registrada ni habilitación manual (no se pierde ningún registro)
function RetirarInscritos({ sesion, inscritos, alRetirar }: { sesion: SesionControl; inscritos: Inscrito[]; alRetirar: () => void }) {
  const [abierto, setAbierto] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [rol, setRol] = useState('')
  const [compania, setCompania] = useState('')
  const [pegar, setPegar] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [elegidos, setElegidos] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const retirables = inscritos.filter((i) => i.presente === null && !i.habilitada)
  const protegidos = inscritos.length - retirables.length
  const q = busqueda.trim().toLowerCase()
  const filtrados = retirables.filter((i) => (!q || `${i.nombre} ${i.correo} ${i.rol ?? ''}`.toLowerCase().includes(q)) && (!rol || (i.rol ?? 'Sin rol BEL') === rol) && (!compania || (i.compania ?? 'Sin compañía') === compania))
  const roles = [...new Set(retirables.map((i) => i.rol ?? 'Sin rol BEL'))].sort()
  const companias = [...new Set(retirables.map((i) => i.compania ?? 'Sin compañía'))].sort()
  const todosVisibles = filtrados.length > 0 && filtrados.every((i) => elegidos.includes(i.perfil_id))
  const marcarVisibles = (si: boolean) => setElegidos(si ? [...new Set([...elegidos, ...filtrados.map((i) => i.perfil_id)])] : elegidos.filter((id) => !filtrados.some((i) => i.perfil_id === id)))
  const aplicarPegado = () => {
    const correos = (pegar ?? '').toLowerCase().match(/[^\s,;<>]+@[^\s,;<>]+/g) ?? []
    const porCorreo = new Map(retirables.map((i) => [i.correo.toLowerCase(), i.perfil_id]))
    const hallados = correos.map((c) => porCorreo.get(c)).filter(Boolean) as string[]
    setElegidos([...new Set([...elegidos, ...hallados])])
    const ignorados = correos.length - hallados.length
    setAviso(`${hallados.length} ${hallados.length === 1 ? 'persona seleccionada' : 'personas seleccionadas'}${ignorados ? `; ${ignorados} correos no están inscritos o ya tienen asistencia registrada` : ''}.`)
    setPegar(null)
  }
  const validos = elegidos.filter((id) => retirables.some((i) => i.perfil_id === id))
  const guardar = async () => {
    setError(null)
    if (!window.confirm(`¿Retirar a ${validos.length} ${validos.length === 1 ? 'persona' : 'personas'} de esta sesión? Podrás volver a inscribirlas.`)) return
    setTrabajando(true)
    try { await retirarVarios(sesion.id, validos); setAviso(`Listo: ${validos.length} ${validos.length === 1 ? 'persona retirada' : 'personas retiradas'} de la sesión.`); setElegidos([]); alRetirar() }
    catch (e) { setError((e as Error).message) }
    setTrabajando(false)
  }
  const sel = 'min-h-[40px] w-full rounded-xl border border-dagrd-navy/20 bg-white px-2 text-sm'
  if (!inscritos.length) return null
  return (
    <section className="tarjeta p-6" aria-labelledby="t-retirar">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="t-retirar" className="text-xl font-black">Retirar inscritos</h2>
        <button type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto} className="text-sm font-bold text-dagrd-azul hover:underline">{abierto ? 'Cerrar' : 'Abrir'}</button>
      </div>
      <p className="mt-1 text-sm text-dagrd-navy/70">Solo se pueden retirar quienes no tienen asistencia registrada ni habilitación manual: así no se pierde ningún registro.</p>
      {aviso && !abierto && <p role="status" className="mt-2 rounded-xl bg-dagrd-petroleo/10 p-2 text-xs font-bold text-dagrd-petroleo">{aviso}</p>}
      {abierto && (
        <>
          {protegidos > 0 && <p className="mt-2 text-xs text-dagrd-navy/60">{protegidos} {protegidos === 1 ? 'inscrito no aparece porque ya tiene' : 'inscritos no aparecen porque ya tienen'} asistencia registrada o habilitación.</p>}
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre, correo o rol" aria-label="Buscar inscritos" className={sel + ' px-3 sm:col-span-2'} />
            <select className={sel} value={rol} onChange={(e) => setRol(e.target.value)} aria-label="Filtrar por rol principal">
              <option value="">Todos los roles</option>{roles.map((o) => <option key={o}>{o}</option>)}
            </select>
            <select className={sel} value={compania} onChange={(e) => setCompania(e.target.value)} aria-label="Filtrar por compañía">
              <option value="">Todas las compañías</option>{companias.map((o) => <option key={o}>{o}</option>)}
            </select>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
            {filtrados.length > 0 ? (
              <label className="flex min-h-[40px] cursor-pointer items-center gap-2 font-bold">
                <input type="checkbox" className="h-5 w-5 accent-[#00394b]" checked={todosVisibles} onChange={(e) => marcarVisibles(e.target.checked)} />
                Seleccionar los {filtrados.length} que se ven
              </label>
            ) : <span />}
            <button type="button" onClick={() => { setPegar(pegar === null ? '' : null); setAviso(null) }} className="font-bold text-dagrd-azul hover:underline">
              {pegar === null ? 'Pegar lista de correos' : 'Cerrar'}</button>
          </div>
          {pegar !== null && (
            <div className="mt-2 rounded-2xl bg-[#f7f7f5] p-3">
              <label className="text-xs font-bold">Pega los correos (de Excel, un correo por línea o separados por comas)
                <textarea value={pegar} onChange={(e) => setPegar(e.target.value)} rows={4} className="mt-1 block w-full rounded-xl border border-dagrd-navy/20 bg-white p-2 text-sm" />
              </label>
              <button type="button" onClick={aplicarPegado} disabled={!pegar.trim()} className="boton-secundario mt-2 min-h-[36px]">Seleccionar estos correos</button>
            </div>
          )}
          {aviso && <p role="status" className="mt-2 rounded-xl bg-dagrd-petroleo/10 p-2 text-xs font-bold text-dagrd-petroleo">{aviso}</p>}
          {filtrados.length === 0 && <p className="mt-3 text-sm text-dagrd-navy/70">{retirables.length ? 'Nadie cumple estos filtros.' : 'Nadie se puede retirar: todos tienen asistencia registrada o habilitación.'}</p>}
          <ul className="mt-3 max-h-80 divide-y divide-dagrd-navy/10 overflow-y-auto">
            {filtrados.map((i) => (
              <li key={i.perfil_id}>
                <label className="flex min-h-[48px] cursor-pointer items-center gap-3 py-2">
                  <input type="checkbox" className="h-5 w-5 accent-[#00394b]" checked={elegidos.includes(i.perfil_id)}
                    onChange={(e) => setElegidos(e.target.checked ? [...elegidos, i.perfil_id] : elegidos.filter((x) => x !== i.perfil_id))} />
                  <span className="min-w-0"><span className="block text-sm font-bold">{i.nombre}</span>
                    <span className="block truncate text-xs text-dagrd-navy/60">{i.rol ?? 'Sin rol BEL'}{i.compania ? ` · ${i.compania}` : ''} · {i.correo}</span></span>
                </label>
              </li>
            ))}
          </ul>
          {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
          <button onClick={guardar} disabled={!validos.length || trabajando} className="boton-secundario mt-4">
            {trabajando ? 'Retirando…' : `Retirar ${validos.length || ''} ${validos.length === 1 ? 'persona' : 'personas'}`}
          </button>
        </>
      )}
    </section>
  )
}

const campo = 'mt-1 block min-h-[44px] w-full rounded-xl border border-dagrd-navy/20 bg-white px-3 text-sm'
const ETIQUETA_ESTADO: Record<string, string> = { programada: 'Programada', realizada: 'Realizada', suspendida: 'Suspendida', cancelada: 'Cancelada' }

function Suspender({ sesion, alTerminar, alCancelar }: { sesion: SesionControl; alTerminar: () => void; alCancelar: () => void }) {
  const [f, setF] = useState({ abordados: '', pendientes: '', obs: '' })
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const enviar = async (e: FormEvent) => {
    e.preventDefault(); setError(null)
    if (!f.abordados.trim() || !f.pendientes.trim()) return setError('Indica los temas abordados y los temas pendientes.')
    setGuardando(true)
    try { await suspenderSesion(sesion.id, f.abordados, f.pendientes, f.obs); alTerminar() } catch (err) { setError((err as Error).message) }
    setGuardando(false)
  }
  return (
    <form onSubmit={enviar} className="tarjeta border-l-8 border-orange-400 p-6" aria-labelledby="t-suspender">
      <h2 id="t-suspender" className="text-xl font-black">Suspender la sesión</h2>
      <p className="mt-1 text-sm text-dagrd-navy/70">
        Úsalo cuando la formación se interrumpe, por ejemplo para atender una emergencia. La asistencia registrada se conserva,
        pero no habilita la misión ni otorga XP hasta que se complete en la sesión reprogramada.
      </p>
      <div className="mt-4 grid gap-4">
        <label><span className="text-sm font-bold">Temas abordados *</span>
          <textarea required rows={3} value={f.abordados} onChange={(e) => setF({ ...f, abordados: e.target.value })} className={`${campo} py-2`} placeholder="Ej.: ingreso a BEL, menú principal" /></label>
        <label><span className="text-sm font-bold">Temas pendientes *</span>
          <textarea required rows={3} value={f.pendientes} onChange={(e) => setF({ ...f, pendientes: e.target.value })} className={`${campo} py-2`} placeholder="Ej.: reto práctico de registro de novedades" /></label>
        <label><span className="text-sm font-bold">Observaciones / motivo</span>
          <textarea rows={2} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} className={`${campo} py-2`} placeholder="Ej.: salida a atención de incendio estructural" /></label>
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" disabled={guardando} className="boton-primario">{guardando ? 'Guardando…' : 'Confirmar suspensión'}</button>
        <button type="button" onClick={alCancelar} className="boton-fantasma">Cancelar</button>
      </div>
    </form>
  )
}

function Reprogramar({ sesion, alCancelar }: { sesion: SesionControl; alCancelar: () => void }) {
  const nav = useNavigate()
  const [f, setF] = useState({ inicio: '', fin: '', lugar: sesion.lugar ?? '', enlace: sesion.enlace ?? '' })
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const enviar = async (e: FormEvent) => {
    e.preventDefault(); setError(null)
    if (!f.inicio || !f.fin) return setError('Indica la nueva fecha y hora de inicio y de fin.')
    if (new Date(f.fin) <= new Date(f.inicio)) return setError('La hora de fin debe ser posterior a la de inicio.')
    setGuardando(true)
    try {
      const nueva = await reprogramarSesion(sesion.id, new Date(f.inicio).toISOString(), new Date(f.fin).toISOString(), f.lugar.trim(), f.enlace.trim())
      nav(`/control/sesion/${nueva}`)
    } catch (err) { setError((err as Error).message) }
    setGuardando(false)
  }
  const ahora = aLocal(new Date().toISOString())
  return (
    <form onSubmit={enviar} className="tarjeta border-l-8 border-dagrd-amarillo p-6" aria-labelledby="t-reprogramar">
      <h2 id="t-reprogramar" className="text-xl font-black">Reprogramar la sesión</h2>
      <p className="mt-1 text-sm text-dagrd-navy/70">Se crea una nueva sesión de {misionesDe(sesion).join(' + ')} con las mismas personas inscritas. Esta sesión queda enlazada a la nueva.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label><span className="text-sm font-bold">Nuevo inicio *</span>
          <input type="datetime-local" required min={ahora} value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} className={campo} /></label>
        <label><span className="text-sm font-bold">Nuevo fin *</span>
          <input type="datetime-local" required min={f.inicio || ahora} value={f.fin} onChange={(e) => setF({ ...f, fin: e.target.value })} className={campo} /></label>
        <label><span className="text-sm font-bold">Lugar</span>
          <input value={f.lugar} onChange={(e) => setF({ ...f, lugar: e.target.value })} className={campo} /></label>
        <label><span className="text-sm font-bold">Enlace</span>
          <input type="url" value={f.enlace} onChange={(e) => setF({ ...f, enlace: e.target.value })} className={campo} /></label>
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" disabled={guardando} className="boton-primario">{guardando ? 'Creando…' : 'Crear sesión reprogramada'}</button>
        <button type="button" onClick={alCancelar} className="boton-fantasma">Cancelar</button>
      </div>
    </form>
  )
}

function Eliminar({ sesion, inscritos, asistieron, alCancelar }: { sesion: SesionControl; inscritos: number; asistieron: number; alCancelar: () => void }) {
  const nav = useNavigate()
  const [motivo, setMotivo] = useState('')
  const [entiendo, setEntiendo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const enviar = async (e: FormEvent) => {
    e.preventDefault(); setError(null)
    if (!motivo.trim()) return setError('Escribe el motivo.')
    setTrabajando(true)
    try { await eliminarSesion(sesion.id, motivo.trim()); nav('/control', { replace: true }) }
    catch (err) { setError((err as Error).message); setTrabajando(false) }
  }
  return (
    <form onSubmit={enviar} className="tarjeta border-l-8 border-red-500 p-6" aria-labelledby="t-eliminar">
      <h2 id="t-eliminar" className="text-xl font-black">Eliminar la sesión</h2>
      <p className="mt-1 text-sm text-dagrd-navy/75">
        Úsalo solo para sesiones de prueba o creadas por error. Se eliminan la sesión, sus {inscritos} inscripciones y sus registros de asistencia y firmas.
        {asistieron > 0 && <strong> {asistieron} {asistieron === 1 ? 'persona tiene' : 'personas tienen'} asistencia marcada: su XP de asistencia y el estado de la misión se recalculan.</strong>}
        {' '}Para una sesión real que no se pudo dictar, usa mejor «Cancelar» o «Suspender».
      </p>
      <label className="mt-3 block text-sm font-bold">Motivo *
        <input required value={motivo} onChange={(e) => setMotivo(e.target.value)} className={campo} placeholder="Ej.: sesión de prueba" /></label>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#00394b]" checked={entiendo} onChange={(e) => setEntiendo(e.target.checked)} />
        Entiendo que no se puede deshacer (queda una copia en la auditoría).</label>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" disabled={!entiendo || trabajando} className="boton bg-red-600 text-white hover:bg-red-700">{trabajando ? 'Eliminando…' : 'Eliminar sesión'}</button>
        <button type="button" onClick={alCancelar} className="boton-fantasma">Volver</button>
      </div>
    </form>
  )
}

function Cancelar({ sesion, alTerminar, alCancelar }: { sesion: SesionControl; alTerminar: () => void; alCancelar: () => void }) {
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const enviar = async (e: FormEvent) => {
    e.preventDefault(); setError(null)
    try { await cambiarEstadoSesion(sesion.id, 'cancelada', motivo.trim()); alTerminar() } catch (err) { setError((err as Error).message) }
  }
  return (
    <form onSubmit={enviar} className="tarjeta p-6" aria-labelledby="t-cancelar">
      <h2 id="t-cancelar" className="text-xl font-black">Cancelar la sesión</h2>
      <label className="mt-3 block"><span className="text-sm font-bold">Motivo *</span>
        <input required value={motivo} onChange={(e) => setMotivo(e.target.value)} className={campo} placeholder="Ej.: no se completó el cupo" /></label>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" className="boton-primario">Confirmar cancelación</button>
        <button type="button" onClick={alCancelar} className="boton-fantasma">Volver</button>
      </div>
    </form>
  )
}

function Historial({ id, version }: { id: string; version: number }) {
  const [h, setH] = useState<CambioEstado[] | null>(null)
  useEffect(() => { historialSesion(id).then(setH).catch(() => setH([])) }, [id, version])
  if (!h?.length) return null
  return (
    <section className="tarjeta p-6" aria-labelledby="t-historial">
      <h2 id="t-historial" className="text-xl font-black">Historial de la sesión</h2>
      <ol className="mt-3 space-y-3">
        {h.map((c, k) => (
          <li key={k} className="flex gap-3 text-sm">
            <span aria-hidden className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-dagrd-azul" />
            <span>
              <span className="font-bold">
                {c.estado_anterior && c.estado_anterior !== c.estado_nuevo ? `${ETIQUETA_ESTADO[c.estado_anterior] ?? c.estado_anterior} → ` : ''}
                {ETIQUETA_ESTADO[c.estado_nuevo] ?? c.estado_nuevo}
              </span>
              {c.motivo && <span className="block text-dagrd-navy/80">{c.motivo}</span>}
              <span className="block text-xs text-dagrd-navy/60">{new Date(c.fecha).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}{c.actor ? ` · ${c.actor}` : ''}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

export default function SesionDetalle() {
  const { id = '' } = useParams()
  const { esGestor, perfil } = useEstado()
  const [sesion, setSesion] = useState<SesionControl | null>(null)
  const [inscritos, setInscritos] = useState<Inscrito[]>([])
  const [error, setError] = useState<string | null>(null)
  const [editando, setEditando] = useState(false)
  const [panel, setPanel] = useState<'suspender' | 'reprogramar' | 'cancelar' | 'eliminar' | null>(null)
  const [version, setVersion] = useState(0)
  // En una sesión libre, misión sobre la que se evalúa el reto o se habilita manualmente
  const [mision, setMision] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    try {
      const s = await obtenerSesion(id); setSesion(s)
      const lista = misionesDe(s); const actual = mision && lista.includes(mision) ? mision : s.modulo_codigo
      if (actual !== mision) setMision(actual)
      setInscritos(await listarInscritos(id, actual)); setVersion((v) => v + 1)
    } catch (e) { setError((e as Error).message) }
  }, [id, mision])
  useEffect(() => { setPanel(null); setEditando(false); setMision(null) }, [id])
  useEffect(() => { cargar() }, [cargar])

  const resumen = useMemo(() => ({
    si: inscritos.filter((i) => i.presente === true).length,
    no: inscritos.filter((i) => i.presente === false).length,
    pend: inscritos.filter((i) => i.presente === null).length,
  }), [inscritos])

  if (error) return <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}</p>
  if (!sesion) return <p role="status">Cargando sesión…</p>
  const m = MODULOS[sesion.modulo_codigo]
  const misiones = misionesDe(sesion)
  const libre = misiones.length > 1
  const misionActiva = mision ?? sesion.modulo_codigo
  const gestiona = esGestor || sesion.instructor_id === perfil?.id

  const estado = async (e: 'programada' | 'realizada') => {
    try { await cambiarEstadoSesion(sesion.id, e); cargar() } catch (err) { setError((err as Error).message) }
  }
  const activa = sesion.estado === 'programada' || sesion.estado === 'realizada'
  const terminar = () => { setPanel(null); cargar() }

  return (
    <div className="space-y-6">
      <Link to="/control" className="inline-flex min-h-[44px] items-center gap-2 text-sm font-bold text-dagrd-navy/70 hover:text-dagrd-navy">
        <IconoAtras className="h-4 w-4" /> Sesiones
      </Link>

      {editando ? (
        <FormularioSesion inicial={sesion} alGuardar={() => { setEditando(false); cargar() }} alCancelar={() => setEditando(false)} />
      ) : (
        <header className="rounded-3xl bg-dagrd-fondo p-6 text-white sm:p-8">
          {libre ? (<>
            <p className="etiqueta text-dagrd-amarillo">Sesión libre · {misiones.length} misiones · {ETIQUETA_ESTADO[sesion.estado]}</p>
            <h1 className="mt-1 text-2xl font-black sm:text-3xl">{sesion.titulo || misiones.join(' + ')}</h1>
            {sesion.descripcion && <p className="mt-2 max-w-3xl text-white/85">{sesion.descripcion}</p>}
            <p className="mt-1 text-sm text-white/70">{misiones.map((c) => `${c} ${MODULOS[c]?.nombre ?? c}`).join(' · ')}</p>
          </>) : (<>
            <p className="etiqueta text-dagrd-amarillo">{sesion.modulo_codigo} · {m?.nombre} · {ETIQUETA_ESTADO[sesion.estado]}</p>
            <h1 className="mt-1 text-2xl font-black sm:text-3xl">{sesion.titulo || m?.mision}</h1>
            {sesion.descripcion && <p className="mt-2 max-w-3xl text-white/85">{sesion.descripcion}</p>}
          </>)}
          <p className="mt-2 text-white/80">{fmtFecha(sesion.inicio)} · {sesion.modalidad}</p>
          <p className="text-white/80">{sesion.lugar ?? ''}{sesion.lugar && sesion.enlace ? ' · ' : ''}
            {sesion.enlace && <a href={sesion.enlace} target="_blank" rel="noreferrer" className="underline">Enlace de conexión</a>}</p>
          <p className="text-white/80">Instructor: {sesion.instructor ?? 'Sin asignar'}</p>
          {sesion.sesion_origen_id && (
            <p className="mt-2 text-sm text-white/80">Reprogramada desde una <Link to={`/control/sesion/${sesion.sesion_origen_id}`} className="font-bold underline">sesión anterior</Link>.</p>
          )}
          {gestiona && (
            <div className="mt-5 flex flex-wrap gap-2">
              {activa && <button onClick={() => setEditando(true)} className="boton border border-white/30 text-white hover:bg-white/10">Editar</button>}
              {sesion.estado === 'programada' && <button onClick={() => estado('realizada')} className="boton-primario">Marcar como realizada</button>}
              {activa && <button onClick={() => setPanel('suspender')} className="boton bg-orange-100 text-orange-900 hover:bg-orange-200">Suspender sesión</button>}
              {(sesion.estado === 'suspendida' || sesion.estado === 'cancelada') && !sesion.reprogramada_en_id && (
                <button onClick={() => setPanel('reprogramar')} className="boton-primario">Reprogramar</button>
              )}
              {sesion.reprogramada_en_id && (
                <Link to={`/control/sesion/${sesion.reprogramada_en_id}`} className="boton-primario">Ver sesión reprogramada</Link>
              )}
              {sesion.estado === 'programada' && resumen.si + resumen.no === 0 && (
                <button onClick={() => setPanel('cancelar')} className="boton text-white/80 hover:bg-white/10">Cancelar sesión</button>
              )}
              {esGestor && <button onClick={() => setPanel('eliminar')} className="boton text-white/70 hover:bg-white/10">Eliminar sesión</button>}
            </div>
          )}
        </header>
      )}

      {panel === 'suspender' && <Suspender sesion={sesion} alTerminar={terminar} alCancelar={() => setPanel(null)} />}
      {panel === 'reprogramar' && <Reprogramar sesion={sesion} alCancelar={() => setPanel(null)} />}
      {panel === 'eliminar' && <Eliminar sesion={sesion} inscritos={inscritos.length} asistieron={resumen.si} alCancelar={() => setPanel(null)} />}
      {panel === 'cancelar' && <Cancelar sesion={sesion} alTerminar={terminar} alCancelar={() => setPanel(null)} />}

      {(sesion.estado === 'suspendida' || sesion.estado === 'cancelada') && (
        <section className="tarjeta border-l-8 border-orange-400 p-6" aria-labelledby="t-novedad">
          <h2 id="t-novedad" className="text-xl font-black">{sesion.estado === 'suspendida' ? 'Sesión suspendida' : 'Sesión cancelada'}</h2>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            {sesion.temas_abordados && <div><dt className="etiqueta text-dagrd-azul">Temas abordados</dt><dd className="mt-1 whitespace-pre-line">{sesion.temas_abordados}</dd></div>}
            {sesion.temas_pendientes && <div><dt className="etiqueta text-dagrd-azul">Temas pendientes</dt><dd className="mt-1 whitespace-pre-line">{sesion.temas_pendientes}</dd></div>}
            {sesion.observaciones_estado && <div className="sm:col-span-2"><dt className="etiqueta text-dagrd-azul">Observaciones</dt><dd className="mt-1 whitespace-pre-line">{sesion.observaciones_estado}</dd></div>}
          </dl>
          <p className="mt-3 text-xs text-dagrd-navy/60">La asistencia de esta sesión queda registrada, pero no habilita la misión ni otorga XP.</p>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <section className="tarjeta p-6" aria-labelledby="t-asistencia">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="t-asistencia" className="text-xl font-black">Asistencia</h2>
            <p className="text-sm text-dagrd-navy/70">{resumen.si} asistieron · {resumen.no} no asistieron · {resumen.pend} sin registrar</p>
          </div>
          <div className="mt-3">
            <DescargasAsistencia filtro={{ sesion: sesion.id }} deshabilitado={inscritos.length === 0}
              nombre={`asistencia-${misiones.join('-')}-${sesion.inicio.slice(0, 10)}`} />
          </div>
          <p className="mt-1 text-xs text-dagrd-navy/60">
            {libre
              ? <>Al marcar «Asistió» se habilitan las actividades de <strong>todas las misiones de la sesión ({misiones.join(', ')})</strong> para la persona y se otorgan 20 XP de asistencia por cada misión (una sola vez por misión). La asistencia sola no aprueba las misiones.</>
              : <>Al marcar «Asistió» se habilitan las actividades de la misión para la persona y se otorgan {sesion.modulo_codigo === 'RI' ? 0 : 20} XP una sola vez por misión. La asistencia sola no aprueba la misión.</>}
          </p>
          {libre && (
            <div className="mt-3 rounded-2xl bg-[#f7f7f5] p-3">
              <p id="t-mision-activa" className="text-sm font-bold">Misión para evaluar el reto y la habilitación manual</p>
              <div role="radiogroup" aria-labelledby="t-mision-activa" className="mt-2 flex flex-wrap gap-2">
                {misiones.map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={misionActiva === c} onClick={() => setMision(c)}
                    className={`min-h-[40px] rounded-pill px-4 text-sm font-bold ${misionActiva === c ? 'bg-dagrd-navy text-white' : 'bg-white text-dagrd-navy ring-1 ring-dagrd-navy/15 hover:bg-[#efefed]'}`}>
                    {c} · {MODULOS[c]?.nombre ?? c}
                  </button>
                ))}
              </div>
            </div>
          )}
          <AsistenciaMasiva sesion={sesion} inscritos={inscritos} alTerminar={cargar} />
          {inscritos.length === 0
            ? <p className="mt-4 text-sm text-dagrd-navy/70">Todavía no hay participantes inscritos.</p>
            : <ul className="mt-2 divide-y divide-dagrd-navy/10">
                {inscritos.map((i) => <FilaAsistencia key={i.perfil_id} i={i} sesion={sesion} modulo={misionActiva} alCambiar={cargar} puedeRetirar={gestiona} />)}
              </ul>}
        </section>
        <div className="space-y-6">
          {gestiona && activa && <Inscribir sesion={sesion} inscritos={inscritos} alInscribir={cargar} />}
          {gestiona && <RetirarInscritos sesion={sesion} inscritos={inscritos} alRetirar={cargar} />}
          <Historial id={sesion.id} version={version} />
        </div>
      </div>
    </div>
  )
}
