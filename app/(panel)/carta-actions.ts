'use server'

import { UUID } from '@/lib/validar'
import { revalidatePath } from 'next/cache'
import { getContexto } from '@/lib/context'
import { CLAVES_ETIQUETAS, ETIQUETAS, MAX_ETIQUETAS_PROPIAS, MAX_VARIANTES, PALETA_ETIQUETAS, leerEtiquetasPropias, type EtiquetaPropia, type Variante } from '@/lib/carta'
import { claveDeNombre } from '@/lib/pedidos'
import { borrarImagenBucket, imagenDelNegocio, subirImagenBucket, type ResultadoSubida } from '@/lib/imagenes-bucket'
import type { ActionResult } from './actions'

const fail = (error: string): ActionResult => ({ ok: false, error })
const text = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim()
const MAX_PRECIO = 99_999_999

async function permiso(opciones: { ajustes?: boolean } = {}) {
  const ctx = await getContexto()
  if (!ctx.modulosActivos.carta) return { ctx, error: 'Este negocio no tiene el módulo Carta' }
  if (!ctx.puedeEscribir) return { ctx, error: 'Tu usuario es de solo lectura' }
  if (opciones.ajustes && !(ctx.puedeAdministrar || ctx.rol === 'encargado')) return { ctx, error: 'Solo dueños, administradores y encargados pueden cambiar los ajustes de la carta' }
  return { ctx, error: null as string | null }
}
const refrescar = (slug: string) => { revalidatePath('/carta'); revalidatePath(`/carta/${slug}`); revalidatePath(`/carta/${slug}/ver`) }

/** "12.500,50" / "12.500" (formato argentino, el punto separa miles), "12500.5" o "$ 12500" → número; vacío → null; inválido → NaN. */
function leerPrecio(t: string): number | null {
  const s = t.replace(/[$\s]/g, '')
  if (!s) return null
  const miles = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)
  const n = Number(miles || s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
  return Number.isFinite(n) && n >= 0 && n <= MAX_PRECIO ? Math.round(n * 100) / 100 : NaN
}

// ---------------------------------------------------------------------------
// Categorías
// ---------------------------------------------------------------------------
export async function guardarCategoria(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  const id = text(fd, 'id'), nombre = text(fd, 'nombre').replace(/\s+/g, ' '), descripcion = text(fd, 'descripcion')
  if (!nombre) return fail('Falta el nombre de la categoría')
  if (nombre.length > 60) return fail('El nombre puede tener hasta 60 letras')
  if (descripcion.length > 300) return fail('La descripción puede tener hasta 300 letras')
  const visible = fd.get('visible') === 'on'
  if (id) {
    if (!UUID.test(id)) return fail('Categoría no válida')
    const { error: e } = await ctx.supabase.from('carta_categorias').update({ nombre, descripcion: descripcion || null, visible }).eq('id', id).eq('negocio_id', ctx.negocio.id)
    if (e) return fail(e.code === '23505' ? 'Ya tenés una categoría con ese nombre' : 'No se pudo guardar la categoría')
  } else {
    const { data: ult } = await ctx.supabase.from('carta_categorias').select('orden').eq('negocio_id', ctx.negocio.id).order('orden', { ascending: false }).limit(1)
    const { error: e } = await ctx.supabase.from('carta_categorias').insert({ negocio_id: ctx.negocio.id, nombre, descripcion: descripcion || null, visible, orden: (ult?.[0]?.orden ?? -1) + 1 })
    if (e) return fail(e.code === '23505' ? 'Ya tenés una categoría con ese nombre' : 'No se pudo crear la categoría')
  }
  refrescar(ctx.negocio.slug)
  return { ok: true }
}

export async function eliminarCategoria(id: string): Promise<ActionResult> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  if (!UUID.test(id)) return fail('Categoría no válida')
  const { count } = await ctx.supabase.from('carta_productos').select('id', { count: 'exact', head: true }).eq('categoria_id', id).eq('negocio_id', ctx.negocio.id)
  if (count) return fail(`La categoría tiene ${count} producto${count === 1 ? '' : 's'}: pasalos a otra categoría o borralos primero`)
  const { error: e } = await ctx.supabase.from('carta_categorias').delete().eq('id', id).eq('negocio_id', ctx.negocio.id)
  if (e) return fail('No se pudo borrar la categoría (para borrar hace falta ser dueño o administrador)')
  refrescar(ctx.negocio.slug)
  return { ok: true }
}

/** Sube o baja una categoría un lugar. */
export async function moverCategoria(id: string, dir: 'arriba' | 'abajo'): Promise<ActionResult> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  const { data } = await ctx.supabase.from('carta_categorias').select('id, orden').eq('negocio_id', ctx.negocio.id).order('orden').order('creado_en')
  const lista = data ?? []
  const i = lista.findIndex((c) => c.id === id)
  const j = dir === 'arriba' ? i - 1 : i + 1
  if (i < 0 || j < 0 || j >= lista.length) return { ok: true }
  ;[lista[i], lista[j]] = [lista[j], lista[i]]
  for (const [k, c] of lista.entries()) if (c.orden !== k) await ctx.supabase.from('carta_categorias').update({ orden: k }).eq('id', c.id).eq('negocio_id', ctx.negocio.id)
  refrescar(ctx.negocio.slug)
  return { ok: true }
}

export async function alternarCategoria(id: string): Promise<ActionResult> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  if (!UUID.test(id)) return fail('Categoría no válida')
  const { data } = await ctx.supabase.from('carta_categorias').select('visible').eq('id', id).eq('negocio_id', ctx.negocio.id).maybeSingle()
  if (!data) return fail('Categoría no encontrada')
  const { error: e } = await ctx.supabase.from('carta_categorias').update({ visible: !data.visible }).eq('id', id).eq('negocio_id', ctx.negocio.id)
  if (e) return fail('No se pudo cambiar')
  refrescar(ctx.negocio.slug)
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Productos
// ---------------------------------------------------------------------------
export async function guardarProducto(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  const id = text(fd, 'id'), categoria = text(fd, 'categoria_id'), nombre = text(fd, 'nombre').replace(/\s+/g, ' '), descripcion = text(fd, 'descripcion')
  if (!UUID.test(categoria)) return fail('Elegí una categoría')
  if (!nombre) return fail('Falta el nombre del producto')
  if (nombre.length > 100) return fail('El nombre puede tener hasta 100 letras')
  if (descripcion.length > 600) return fail('La descripción puede tener hasta 600 letras')
  const precio = leerPrecio(text(fd, 'precio'))
  if (precio !== null && Number.isNaN(precio)) return fail('El precio no es válido (ej. 12500 o 12.500,50)')

  let variantes: Variante[] = []
  try {
    const crudas = JSON.parse(text(fd, 'variantes') || '[]') as { nombre?: unknown; precio?: unknown }[]
    if (!Array.isArray(crudas)) throw new Error()
    for (const v of crudas) {
      const n = String(v.nombre ?? '').trim().replace(/\s+/g, ' '), p = leerPrecio(String(v.precio ?? ''))
      if (!n && (p === null)) continue   // fila vacía
      if (!n) return fail('Cada opción de precio necesita un nombre (ej. Chica, Grande)')
      if (n.length > 40) return fail('El nombre de una opción puede tener hasta 40 letras')
      if (p === null || Number.isNaN(p)) return fail(`El precio de "${n}" no es válido`)
      variantes.push({ nombre: n, precio: p })
    }
  } catch { return fail('Las opciones de precio no son válidas') }
  if (variantes.length > MAX_VARIANTES) return fail(`Hasta ${MAX_VARIANTES} opciones de precio por producto`)

  const validas = [...CLAVES_ETIQUETAS, ...(await etiquetasPropias(ctx)).map((e) => e.clave)]
  const etiquetas = [...new Set(fd.getAll('etiquetas').map(String))].filter((e) => validas.includes(e))
  const imagen = text(fd, 'imagen_path') || null
  // Una foto que ya tenía el producto como dirección completa (viene de otro sistema) se conserva tal cual; cualquier otra tiene que ser una subida a este negocio.
  const fotoPrevia = id && UUID.test(id) ? ((await ctx.supabase.from('carta_productos').select('imagen_path').eq('id', id).eq('negocio_id', ctx.negocio.id).maybeSingle()).data?.imagen_path ?? null) : null
  if (imagen && !imagenDelNegocio(imagen, ctx.negocio.id) && !(/^https:\/\//i.test(imagen) && imagen === fotoPrevia)) return fail('La foto no es válida: volvé a subirla')
  const datos = {
    categoria_id: categoria, nombre, descripcion: descripcion || null, precio, variantes, etiquetas, imagen_path: imagen,
    disponible: fd.get('disponible') === 'on', visible: fd.get('visible') === 'on', destacado: fd.get('destacado') === 'on', solo_local: fd.get('solo_local') === 'on',
  }

  if (id) {
    if (!UUID.test(id)) return fail('Producto no válido')
    const { data: previo } = await ctx.supabase.from('carta_productos').select('imagen_path').eq('id', id).eq('negocio_id', ctx.negocio.id).maybeSingle()
    if (!previo) return fail('Producto no encontrado')
    const { error: e } = await ctx.supabase.from('carta_productos').update(datos).eq('id', id).eq('negocio_id', ctx.negocio.id)
    if (e) return fail('No se pudo guardar el producto')
    if (previo.imagen_path && previo.imagen_path !== imagen) await borrarImagenBucket(previo.imagen_path, ctx.negocio.id)
  } else {
    const { data: ult } = await ctx.supabase.from('carta_productos').select('orden').eq('categoria_id', categoria).eq('negocio_id', ctx.negocio.id).order('orden', { ascending: false }).limit(1)
    const { error: e } = await ctx.supabase.from('carta_productos').insert({ ...datos, negocio_id: ctx.negocio.id, orden: (ult?.[0]?.orden ?? -1) + 1 })
    if (e) return fail('No se pudo crear el producto')
  }
  refrescar(ctx.negocio.slug)
  return { ok: true }
}

export async function eliminarProducto(id: string): Promise<ActionResult> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  if (!UUID.test(id)) return fail('Producto no válido')
  const { data: p } = await ctx.supabase.from('carta_productos').select('imagen_path').eq('id', id).eq('negocio_id', ctx.negocio.id).maybeSingle()
  const { error: e } = await ctx.supabase.from('carta_productos').delete().eq('id', id).eq('negocio_id', ctx.negocio.id)
  if (e) return fail('No se pudo borrar el producto (para borrar hace falta ser dueño o administrador)')
  await borrarImagenBucket(p?.imagen_path, ctx.negocio.id)
  refrescar(ctx.negocio.slug)
  return { ok: true }
}

/** Sube o baja un producto un lugar dentro de su categoría. */
export async function moverProducto(id: string, dir: 'arriba' | 'abajo'): Promise<ActionResult> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  const { data: p } = await ctx.supabase.from('carta_productos').select('categoria_id').eq('id', id).eq('negocio_id', ctx.negocio.id).maybeSingle()
  if (!p) return fail('Producto no encontrado')
  const { data } = await ctx.supabase.from('carta_productos').select('id, orden').eq('categoria_id', p.categoria_id).eq('negocio_id', ctx.negocio.id).order('orden').order('creado_en')
  const lista = data ?? []
  const i = lista.findIndex((c) => c.id === id), j = dir === 'arriba' ? i - 1 : i + 1
  if (i < 0 || j < 0 || j >= lista.length) return { ok: true }
  ;[lista[i], lista[j]] = [lista[j], lista[i]]
  for (const [k, c] of lista.entries()) if (c.orden !== k) await ctx.supabase.from('carta_productos').update({ orden: k }).eq('id', c.id).eq('negocio_id', ctx.negocio.id)
  refrescar(ctx.negocio.slug)
  return { ok: true }
}

/** Cambia un interruptor del producto: disponible (agotado), visible (oculto), destacado o solo_local (solo consumo en el local). */
export async function alternarProducto(id: string, campo: 'disponible' | 'visible' | 'destacado' | 'solo_local'): Promise<ActionResult> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  if (!UUID.test(id) || !['disponible', 'visible', 'destacado', 'solo_local'].includes(campo)) return fail('Producto no válido')
  const { data } = await ctx.supabase.from('carta_productos').select(campo).eq('id', id).eq('negocio_id', ctx.negocio.id).maybeSingle()
  if (!data) return fail('Producto no encontrado')
  const { error: e } = await ctx.supabase.from('carta_productos').update({ [campo]: !(data as unknown as Record<string, boolean>)[campo] }).eq('id', id).eq('negocio_id', ctx.negocio.id)
  if (e) return fail('No se pudo cambiar')
  refrescar(ctx.negocio.slug)
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Fotos
// ---------------------------------------------------------------------------
/** Sube una foto al bucket público "carta" (el navegador ya la achicó). Devuelve la ruta para guardarla en el producto. */
export async function subirImagen(fd: FormData): Promise<ResultadoSubida> {
  const { ctx, error } = await permiso(); if (error) return { ok: false, error }
  return subirImagenBucket(ctx.negocio.id, fd.get('archivo'), 'foto')
}

/** Borra una foto que se subió pero no se llegó a guardar en ningún producto (se cerró el diálogo). */
export async function descartarImagen(path: string): Promise<ActionResult> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  if (!imagenDelNegocio(path, ctx.negocio.id)) return fail('Foto no válida')
  const { count } = await ctx.supabase.from('carta_productos').select('id', { count: 'exact', head: true }).eq('imagen_path', path).eq('negocio_id', ctx.negocio.id)
  if (!count) await borrarImagenBucket(path, ctx.negocio.id)
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Etiquetas de colores (propias del negocio)
// ---------------------------------------------------------------------------
type CtxCarta = Awaited<ReturnType<typeof permiso>>['ctx']
async function etiquetasPropias(ctx: CtxCarta): Promise<EtiquetaPropia[]> {
  const { data } = await ctx.supabase.from('carta_config').select('etiquetas').eq('negocio_id', ctx.negocio.id).maybeSingle()
  return leerEtiquetasPropias(data?.etiquetas)
}
const guardarEtiquetas = async (ctx: CtxCarta, lista: EtiquetaPropia[]) => (await ctx.supabase.from('carta_config').upsert({ negocio_id: ctx.negocio.id, etiquetas: lista })).error
const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Crea una etiqueta propia (nombre y color de la paleta). Devuelve la lista completa para que la pantalla se actualice. */
export async function crearEtiquetaCarta(label: string, color: string): Promise<ActionResult & { etiquetas?: EtiquetaPropia[] }> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  const nombre = String(label ?? '').trim().replace(/\s+/g, ' ')
  if (!nombre) return fail('Escribí el nombre de la etiqueta')
  if (nombre.length > 24) return fail('El nombre puede tener hasta 24 letras')
  const hex = String(color ?? '').toLowerCase()
  if (!PALETA_ETIQUETAS.some((c) => c.hex === hex)) return fail('Elegí uno de los colores')
  const propias = await etiquetasPropias(ctx)
  if (propias.length >= MAX_ETIQUETAS_PROPIAS) return fail(`Hasta ${MAX_ETIQUETAS_PROPIAS} etiquetas propias`)
  if ([...ETIQUETAS.map((e) => e.label), ...propias.map((e) => e.label)].some((l) => sinTildes(l) === sinTildes(nombre))) return fail('Ya hay una etiqueta con ese nombre')
  const base = ('x_' + claveDeNombre(nombre)).slice(0, 26)
  let clave = base, n = 2
  while (propias.some((e) => e.clave === clave)) clave = `${base}_${n++}`
  const lista = [...propias, { clave, label: nombre, color: hex }]
  if (await guardarEtiquetas(ctx, lista)) return fail('No se pudo crear la etiqueta')
  refrescar(ctx.negocio.slug)
  return { ok: true, etiquetas: lista }
}

/** Borra una etiqueta propia y se la saca a los productos que la tenían. */
export async function borrarEtiquetaCarta(clave: string): Promise<ActionResult & { etiquetas?: EtiquetaPropia[] }> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  const propias = await etiquetasPropias(ctx)
  if (!propias.some((e) => e.clave === clave)) return fail('La etiqueta no existe')
  const lista = propias.filter((e) => e.clave !== clave)
  if (await guardarEtiquetas(ctx, lista)) return fail('No se pudo borrar la etiqueta')
  const { data: usados } = await ctx.supabase.from('carta_productos').select('id, etiquetas').eq('negocio_id', ctx.negocio.id).contains('etiquetas', [clave])
  for (const p of usados ?? []) await ctx.supabase.from('carta_productos').update({ etiquetas: (p.etiquetas as string[]).filter((e) => e !== clave) }).eq('id', p.id).eq('negocio_id', ctx.negocio.id)
  refrescar(ctx.negocio.slug)
  return { ok: true, etiquetas: lista }
}

// ---------------------------------------------------------------------------
// Ajustes de la carta pública
// ---------------------------------------------------------------------------
export async function guardarAjustesCarta(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { ctx, error } = await permiso({ ajustes: true }); if (error) return fail(error)
  const titulo = text(fd, 'titulo'), mensaje = text(fd, 'mensaje'), moneda = text(fd, 'moneda') || '$'
  if (titulo.length > 80) return fail('El título puede tener hasta 80 letras')
  if (mensaje.length > 400) return fail('El mensaje puede tener hasta 400 letras')
  if (moneda.length > 4) return fail('La moneda puede tener hasta 4 caracteres')
  const { error: e } = await ctx.supabase.from('carta_config').upsert({
    negocio_id: ctx.negocio.id, publica: fd.get('publica') === 'on', titulo: titulo || null, mensaje: mensaje || null, mostrar_precios: fd.get('mostrar_precios') === 'on', moneda, lectura: fd.get('lectura') === 'on',
  })
  if (e) return fail('No se pudieron guardar los ajustes')
  refrescar(ctx.negocio.slug)
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Importar desde texto
// ---------------------------------------------------------------------------
export type ResultadoImportacion = ActionResult & { omitidas?: number; categorias?: number }

/**
 * Carga varios productos de una vez. Una línea por producto: Categoría | Producto | Precio | Descripción
 * (separador "|", ";" o tabulación; precio y descripción opcionales). Las categorías que no existen se crean.
 */
export async function importarCarta(_prev: ResultadoImportacion | null, fd: FormData): Promise<ResultadoImportacion> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  const lineas = text(fd, 'texto').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (!lineas.length) return fail('Pegá al menos una línea')
  if (lineas.length > 300) return fail('Hasta 300 productos por vez')

  const { data: cats } = await ctx.supabase.from('carta_categorias').select('id, nombre, orden').eq('negocio_id', ctx.negocio.id)
  const porNombre = new Map((cats ?? []).map((c) => [c.nombre.trim().toLowerCase(), c.id as string]))
  let ordenCat = Math.max(-1, ...(cats ?? []).map((c) => c.orden)) + 1
  const { data: prods } = await ctx.supabase.from('carta_productos').select('categoria_id, orden').eq('negocio_id', ctx.negocio.id)
  const ordenProd = new Map<string, number>()
  for (const p of prods ?? []) ordenProd.set(p.categoria_id, Math.max(ordenProd.get(p.categoria_id) ?? -1, p.orden))

  let omitidas = 0, categoriasNuevas = 0
  const filas: Record<string, unknown>[] = []
  for (const l of lineas) {
    const [cat, nom, pre, ...resto] = l.split(/\s*[|;\t]\s*/)
    const nombreCat = (cat ?? '').replace(/\s+/g, ' ').trim(), nombre = (nom ?? '').replace(/\s+/g, ' ').trim()
    const precio = leerPrecio(pre ?? ''), descripcion = resto.join(' ').trim()
    if (!nombreCat || !nombre || nombreCat.length > 60 || nombre.length > 100 || (precio !== null && Number.isNaN(precio)) || descripcion.length > 600) { omitidas++; continue }
    let catId = porNombre.get(nombreCat.toLowerCase())
    if (!catId) {
      const { data: nueva, error: e } = await ctx.supabase.from('carta_categorias').insert({ negocio_id: ctx.negocio.id, nombre: nombreCat, orden: ordenCat++ }).select('id').single()
      if (e || !nueva) { omitidas++; continue }
      catId = nueva.id as string; porNombre.set(nombreCat.toLowerCase(), catId); categoriasNuevas++
    }
    const orden = (ordenProd.get(catId) ?? -1) + 1; ordenProd.set(catId, orden)
    filas.push({ negocio_id: ctx.negocio.id, categoria_id: catId, nombre, precio, descripcion: descripcion || null, orden })
  }
  if (!filas.length) return { ok: false, error: `Ninguna línea se pudo leer (${omitidas} omitidas). El formato es: Categoría | Producto | Precio | Descripción`, omitidas }
  for (let i = 0; i < filas.length; i += 100) {
    const { error: e } = await ctx.supabase.from('carta_productos').insert(filas.slice(i, i + 100))
    if (e) return fail('No se pudieron cargar todos los productos')
  }
  refrescar(ctx.negocio.slug)
  return { ok: true, cantidad: filas.length, omitidas, categorias: categoriasNuevas }
}

/** Qué cambia cada acción masiva sobre los productos elegidos. */
const ACCIONES_MASIVAS = {
  ocultar: { visible: false }, mostrar: { visible: true },
  agotar: { disponible: false }, disponible: { disponible: true },
  solo_local: { solo_local: true }, pedible: { solo_local: false },
} as const
export type AccionMasiva = keyof typeof ACCIONES_MASIVAS
const MAX_MASIVO = 1000

/**
 * Cambia de una vez varios productos del negocio (ocultar / mostrar / agotar / volver a disponible / solo en el local / pedible).
 * El catálogo es uno solo: el cambio vale para la carta pública y para la de pedidos. Devuelve cuántos productos cambió.
 */
export async function cambiarProductos(ids: string[], accion: AccionMasiva): Promise<ActionResult & { cantidad?: number }> {
  const { ctx, error } = await permiso(); if (error) return fail(error)
  const patch = ACCIONES_MASIVAS[accion]
  if (!patch) return fail('Acción no válida')
  const lista = [...new Set((Array.isArray(ids) ? ids : []).map(String))]
  if (!lista.length) return fail('No elegiste ningún producto')
  if (lista.length > MAX_MASIVO || lista.some((i) => !UUID.test(i))) return fail('La selección no es válida')
  const { data, error: e } = await ctx.supabase.from('carta_productos').update(patch).in('id', lista).eq('negocio_id', ctx.negocio.id).select('id')
  if (e) return fail('No se pudieron cambiar los productos')
  refrescar(ctx.negocio.slug)
  return { ok: true, cantidad: data?.length ?? 0 }
}
