import { GROUP_META } from '../graph/palette'
import type { LayoutName } from '../graph/layouts'
import type { GraphNodeData, NodeGroup } from '../types/entities'
import { FONT, LabelGrid, SPRITE_MAX, roundedBox, shorten, Sprites, themeColors, wrapText, type Theme } from './draw'
import { layoutFocus, layoutMap, layoutTimelineFocus, SPACIOUS_MAX, type Placement } from './layout'
import { COMPANIES_BEHIND, linkStyle, nodeName, SECTOR_TITLE, targetNote, type AtlasModel } from './model'

export interface MapView {
  model: AtlasModel
  layout: LayoutName
  visibleIds: Set<string>
  focusId: string | null
  /** Recorded connections of the focus that the filters leave in view, in any order. */
  neighborIds: string[]
  /** Connections that are not direct links, such as companies behind a product. */
  indirectIds: Set<string>
  /** Entries to pick out inside the focus; the rest of it fades. */
  emphasis: { group?: NodeGroup; shared?: boolean } | null
  dark: boolean
  largeText: boolean
}
interface Handlers {
  onSelect: (id: string) => void
  onBack: () => void
  onDrawn: () => void
  onMoved: (count: number) => void
}
/** An entry in front of the map: where it is, where it is going, and when. */
interface Actor { id: string; node: GraphNodeData; x: number; y: number; r: number; fromX: number; fromY: number; fromR: number; toX: number; toY: number; toR: number; start: number; leaving: boolean }
interface Camera { x: number; y: number; zoom: number }

const FLIGHT_MS = 340
const WAVE_MS = 420
const CAMERA_MS = 380
/** Below this many restored entries the map is laid out again without the hidden ones. */
const REPACK_BELOW = 1200
const DRAG_START = 5
const HOLD_MS = 350
const ease = (t: number) => 1 - (1 - t) ** 3
/** On the whole map shapes grow slower than the distances, which leaves room for names. */
const drawnSize = (r: number, zoom: number) => r * (zoom > 1 ? zoom ** 0.55 : zoom)
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * The Atlas map on two canvases. The lower one holds the whole map as a
 * picture that is only redrawn when it has to be, a slice at a time, so the
 * page never waits for it. The upper one holds names, the entry in focus with
 * its connections, and whatever is being dragged.
 */
export class AtlasEngine {
  private mapCanvas = document.createElement('canvas')
  private topCanvas = document.createElement('canvas')
  private tip = document.createElement('div')
  private top: CanvasRenderingContext2D
  private view: MapView | null = null
  private colors: Theme = themeColors(false)
  private sprites = new Sprites(this.colors)
  private map: Placement | null = null
  private mapKey = ''
  private mapIndex = new Map<string, number>()
  private paintOrder: number[] = []
  private focus: Placement | null = null
  private origin = { x: 0, y: 0 }
  private actors = new Map<string, Actor>()
  /** Places chosen by dragging, per view. Kept for this visit only. */
  private moved = new Map<string, Map<string, { x: number; y: number }>>()
  private camera: Camera = { x: 0, y: 0, zoom: 1 }
  /** Set when movements are planned: their clock starts with the first picture, however slow the page is. */
  private planned = 0
  private flight: { from: Camera; to: Camera; start: number } | null = null
  private painted: Camera | null = null
  private paintRun = 0
  private paintMs = 0
  private settle = 0
  private frame = 0
  private hover: string | null = null
  private drag: { id: string; dx: number; dy: number } | null = null
  private pointers = new Map<number, { x: number; y: number }>()
  private press: { x: number; y: number; id: string | null; moved: boolean; hold: number; pinch: number } | null = null
  private width = 0
  private height = 0
  private ratio = 1
  private sizeKnown = false
  private drawn = false
  private userMoved = false
  private observer: ResizeObserver
  /** Where each name in the focused view was last drawn, for selecting it. */
  private nameBoxes: { id: string; x1: number; x2: number; y1: number; y2: number }[] = []
  private lastClick = { x: 0, y: 0, at: 0 }
  private repacked = false
  private noteCache = new Map<string, string>()

  constructor(private box: HTMLElement, private handlers: Handlers) {
    this.mapCanvas.className = 'atlas-layer atlas-layer-map'
    this.topCanvas.className = 'atlas-layer'
    this.tip.className = 'atlas-tip'
    this.tip.hidden = true
    box.append(this.mapCanvas, this.topCanvas, this.tip)
    this.top = this.topCanvas.getContext('2d')!
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(box)
    box.addEventListener('pointerdown', this.down)
    box.addEventListener('pointermove', this.move)
    box.addEventListener('pointerup', this.up)
    box.addEventListener('pointercancel', this.cancel)
    box.addEventListener('pointerleave', this.leave)
    box.addEventListener('wheel', this.wheel, { passive: false })
    document.fonts?.ready.then(() => this.draw())
  }

  destroy() {
    this.paintRun++
    cancelAnimationFrame(this.frame)
    window.clearTimeout(this.settle)
    if (this.press) window.clearTimeout(this.press.hold)
    this.observer.disconnect()
    for (const [type, listener] of [['pointerdown', this.down], ['pointermove', this.move], ['pointerup', this.up], ['pointercancel', this.cancel], ['pointerleave', this.leave], ['wheel', this.wheel]] as const) this.box.removeEventListener(type, listener as EventListener)
    this.box.replaceChildren()
  }

  // -------------------------------------------------------------- what to show

  show(view: MapView) {
    const before = this.view
    // An entry being dragged is put down before its view is replaced.
    if (before && this.drag && (before.focusId !== view.focusId || before.layout !== view.layout)) this.drop()
    this.view = view
    if (!before || before.dark !== view.dark) {
      this.colors = themeColors(view.dark)
      this.sprites = new Sprites(this.colors)
      this.painted = null
    }
    if (before?.model !== view.model) { this.noteCache.clear(); this.mapKey = '' }
    if (!this.sizeKnown) this.measure()
    const mapChanged = !before || before.model !== view.model || before.layout !== view.layout || before.visibleIds !== view.visibleIds
    const rearranged = mapChanged && this.placeMap()
    const focusChanged = mapChanged || before.focusId !== view.focusId || before.neighborIds !== view.neighborIds
    if (focusChanged) {
      this.placeFocus()
      // A small change of filters keeps the current view; a new subject gets its own.
      if (!before || before.focusId !== view.focusId || before.layout !== view.layout || before.neighborIds.length !== view.neighborIds.length || rearranged || (mapChanged && !this.userMoved)) this.fit(Boolean(before) && before!.layout === view.layout && !rearranged)
    }
    if (mapChanged || before?.dark !== view.dark) this.paintMap()
    this.setTip(null)
    this.reportMoved()
    this.draw()
  }

  /** The whole map and its rearranged, filtered form each keep their own moved entries. */
  private get mapMovesKey() { return `${this.view!.layout}:${this.repacked ? '*' : ''}` }
  private get viewKey() { return this.view!.focusId ? `${this.view!.layout}:${this.view!.focusId}` : this.mapMovesKey }
  private movedHere(create = false) {
    let places = this.moved.get(this.viewKey)
    if (!places && create) this.moved.set(this.viewKey, places = new Map())
    return places
  }
  private reportMoved() { this.handlers.onMoved(this.movedHere()?.size ?? 0) }

  /** Lays out the whole map when needed; true when entries now stand elsewhere. */
  private placeMap(): boolean {
    const { model, layout, visibleIds } = this.view!
    // Filters leave gaps, so places stay familiar, until only a small part of the map is left.
    const repack = visibleIds.size < REPACK_BELOW
    const key = repack ? '' : layout
    if (key && key === this.mapKey) return false
    this.mapKey = key
    this.repacked = repack
    if (repack) this.moved.delete(`${layout}:*`)
    this.map = layoutMap(model, layout, repack ? visibleIds : model.nodesById.keys())
    this.mapIndex = new Map(this.map.places.map((place, index) => [place.id, index]))
    this.paintOrder = model.byImportance.flatMap(id => this.mapIndex.get(id) ?? [])
    return true
  }

  private home(id: string): { x: number; y: number; r: number } | null {
    const moved = this.moved.get(this.mapMovesKey)?.get(id)
    const index = this.mapIndex.get(id)
    const island = this.map!.islands.find(item => item.id === id)
    const place = index !== undefined ? this.map!.places[index] : island && { ...island, r: island.hub }
    return place ? { x: moved?.x ?? place.x, y: moved?.y ?? place.y, r: place.r } : null
  }

  private placeFocus() {
    const { model, layout, focusId, neighborIds } = this.view!
    const now = performance.now(), still = calm()
    this.planned = now
    this.focus = !focusId || !model.nodesById.has(focusId) ? null
      : layout === 'timeline' ? layoutTimelineFocus(model, focusId, neighborIds) : layoutFocus(model, focusId, neighborIds, this.width < 620)
    const home = focusId ? this.home(focusId) : null
    this.origin = this.focus && layout === 'islands' && home ? { x: home.x, y: home.y } : { x: 0, y: 0 }
    const kept = new Set<string>(), moved = this.movedHere()
    for (const place of this.focus?.places ?? []) {
      kept.add(place.id)
      const offset = moved?.get(place.id) ?? place, at = { x: this.origin.x + offset.x, y: this.origin.y + offset.y }
      const from = this.actors.get(place.id) ?? this.home(place.id) ?? { ...at, r: place.r }
      const start = still ? now - 10000 : now + (place.id === focusId ? 0 : 60 + place.wave * WAVE_MS)
      this.actors.set(place.id, { id: place.id, node: model.nodesById.get(place.id)!, x: from.x, y: from.y, r: from.r, fromX: from.x, fromY: from.y, fromR: from.r, toX: at.x, toY: at.y, toR: place.r, start, leaving: false })
    }
    for (const actor of this.actors.values()) {
      if (kept.has(actor.id)) continue
      const home = this.home(actor.id)
      if (still || !home || actor.leaving) { this.actors.delete(actor.id); continue }
      Object.assign(actor, { fromX: actor.x, fromY: actor.y, fromR: actor.r, toX: home.x, toY: home.y, toR: home.r, start: now, leaving: true })
    }
    // In Timeline a second set of stacks behind the first would only confuse.
    this.mapCanvas.style.opacity = this.focus ? layout === 'timeline' ? '0' : '0.1' : '1'
  }

  /** Put entries that were dragged in this view back in their places. */
  resetMoved() {
    this.moved.delete(this.viewKey)
    const now = performance.now()
    for (const place of this.focus?.places ?? []) {
      const actor = this.actors.get(place.id)
      if (actor) Object.assign(actor, { fromX: actor.x, fromY: actor.y, toX: this.origin.x + place.x, toY: this.origin.y + place.y, start: now })
    }
    if (!this.focus) this.paintMap()
    this.reportMoved()
    this.draw()
  }

  // -------------------------------------------------------------------- camera

  private measure() {
    this.width = this.box.clientWidth; this.height = this.box.clientHeight
    this.ratio = Math.min(window.devicePixelRatio || 1, 2)
    if (!this.width || !this.height) return false
    for (const canvas of [this.mapCanvas, this.topCanvas]) { canvas.width = this.width * this.ratio; canvas.height = this.height * this.ratio }
    this.painted = null
    return this.sizeKnown = true
  }
  private resize() {
    if (!this.view || (this.box.clientWidth === this.width && this.box.clientHeight === this.height)) return
    const narrow = this.width < 620
    if (!this.measure()) return
    if (narrow !== this.width < 620) this.placeFocus()
    if (!this.userMoved) this.fit(false)
    this.paintMap(); this.draw()
  }

  private fitted(whole = false): Camera {
    const place = this.focus ?? this.map!
    const { x1, y1, x2, y2 } = place.bounds
    const margin = this.width < 620 ? 6 : 16, top = this.width < 620 ? 6 : 10
    const across = (this.width - margin * 2) / (x2 - x1), down = (this.height - top - margin) / (y2 - y1)
    const phone = this.width < 620, column = phone && this.focus && !this.focus.wedges.length && !this.focus.axis
    // A phone reads the column of names from the top; Timeline opens on recent years.
    let zoom = Math.min(across, down, place === this.map ? 1.6 : 1.35)
    if (column) zoom = Math.min(across, 1.1)
    if (place.axis && !whole) zoom = Math.max(zoom, place.captions.length ? 0.68 : Math.min(phone ? 0.62 : 0.44, down))
    const x = place.axis && zoom > across ? x2 - (this.width / 2 - margin) / zoom : (x1 + x2) / 2
    const y = zoom > down ? y1 + (this.height / 2 - top) / zoom : (y1 + y2) / 2
    return { x: x + (this.focus ? this.origin.x : 0), y: y + (this.focus ? this.origin.y : 0) - (zoom > down ? 0 : (top - margin) / 2 / zoom), zoom }
  }
  /** `whole` shows everything, however small; otherwise Timeline keeps a readable size. */
  fit(animate = true, whole = false) {
    if (!this.map || !this.sizeKnown) return
    this.userMoved = false
    this.goTo(this.fitted(whole), animate)
  }
  private goTo(to: Camera, animate: boolean) {
    if (animate && !calm()) this.flight = { from: { ...this.camera }, to, start: performance.now() }
    else { this.camera = to; this.flight = null; this.paintMap() }
    this.draw()
  }
  zoomBy(factor: number) { this.zoomAt(factor, this.width / 2, this.height / 2) }
  private zoomAt(factor: number, sx: number, sy: number) {
    const zoom = clamp(this.camera.zoom * factor, 0.2, 9), at = this.toWorld(sx, sy)
    this.flight = null; this.userMoved = true
    this.camera = { zoom, x: at.x - (sx - this.width / 2) / zoom, y: at.y - (sy - this.height / 2) / zoom }
    this.mapFollows(); this.draw()
  }
  private toWorld(sx: number, sy: number) { return { x: this.camera.x + (sx - this.width / 2) / this.camera.zoom, y: this.camera.y + (sy - this.height / 2) / this.camera.zoom } }
  private sx(x: number) { return (x - this.camera.x) * this.camera.zoom + this.width / 2 }
  private sy(y: number) { return (y - this.camera.y) * this.camera.zoom + this.height / 2 }

  // ---------------------------------------------------- lower canvas: whole map

  /** During a gesture the last picture is moved and scaled; a sharp one follows. */
  private mapFollows() {
    const from = this.painted
    if (from) {
      const scale = this.camera.zoom / from.zoom
      const x = (from.x - this.camera.x) * this.camera.zoom + this.width / 2 * (1 - scale), y = (from.y - this.camera.y) * this.camera.zoom + this.height / 2 * (1 - scale)
      this.mapCanvas.style.transform = `translate(${x}px,${y}px) scale(${scale})`
    }
    window.clearTimeout(this.settle)
    // Behind a focus the map is a faint backdrop, so it can wait longer.
    this.settle = window.setTimeout(() => this.paintMap(), this.paintMs < 9 && !this.focus ? 0 : 130)
  }

  private paintMap() {
    if (!this.map || !this.view || !this.sizeKnown) return
    const run = ++this.paintRun, { view, map, ratio, width, height } = this, camera = { ...this.camera }
    const first = !this.drawn
    // The first picture appears piece by piece; later ones are swapped in when complete.
    const target = first ? this.mapCanvas : Object.assign(document.createElement('canvas'), { width: this.mapCanvas.width, height: this.mapCanvas.height })
    const ctx = target.getContext('2d')!
    if (first) { this.painted = camera; this.mapCanvas.style.transform = '' }
    const moved = this.moved.get(this.mapMovesKey)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    const sx = (x: number) => (x - camera.x) * camera.zoom + width / 2, sy = (y: number) => (y - camera.y) * camera.zoom + height / 2
    for (const island of map.islands) {
      ctx.beginPath(); ctx.arc(sx(island.x), sy(island.y), island.r * camera.zoom, 0, Math.PI * 2)
      ctx.fillStyle = this.colors.line; ctx.globalAlpha = view.dark ? 0.09 : 0.07; ctx.fill()
      ctx.globalAlpha = 0.3; ctx.strokeStyle = this.colors.line; ctx.lineWidth = 1; ctx.stroke()
    }
    ctx.globalAlpha = 1
    if (map.axis) this.paintAxis(ctx, map, 0, 0, camera)
    let index = 0, spent = 0
    const step = () => {
      if (run !== this.paintRun) return
      const start = performance.now()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      while (index < this.paintOrder.length && (index % 64 || performance.now() - start < 9)) {
        const place = map.places[this.paintOrder[index++]]
        if (!view.visibleIds.has(place.id)) continue
        if (this.drag?.id === place.id && !this.focus) continue
        const at = moved?.get(place.id) ?? place, x = sx(at.x), y = sy(at.y), r = Math.max(1.1, drawnSize(place.r, camera.zoom))
        if (x < -r || y < -r || x > width + r || y > height + r) continue
        const node = view.model.nodesById.get(place.id)!
        if (r * ratio > SPRITE_MAX) { this.sprites.paint(ctx, node, x * ratio, y * ratio, r * ratio); continue }
        const sprite = this.sprites.get(node, r * ratio)
        ctx.drawImage(sprite, Math.round(x * ratio - sprite.width / 2), Math.round(y * ratio - sprite.height / 2))
      }
      spent += performance.now() - start
      if (index < this.paintOrder.length) { requestAnimationFrame(step); return }
      this.paintMs = spent
      if (!first) {
        const shown = this.mapCanvas.getContext('2d')!
        shown.setTransform(1, 0, 0, 1, 0, 0)
        shown.clearRect(0, 0, target.width, target.height)
        shown.drawImage(target, 0, 0)
        this.painted = camera
        this.mapCanvas.style.transform = ''
        if (this.camera.x !== camera.x || this.camera.y !== camera.y || this.camera.zoom !== camera.zoom) this.mapFollows()
      } else { this.drawn = true; this.handlers.onDrawn() }
    }
    step()
  }

  private paintAxis(ctx: CanvasRenderingContext2D, place: Placement, ox: number, oy: number, camera: Camera) {
    const { columns, lanes, bottom } = place.axis!
    const sx = (x: number) => (x + ox - camera.x) * camera.zoom + this.width / 2, sy = (y: number) => (y + oy - camera.y) * camera.zoom + this.height / 2
    ctx.strokeStyle = this.colors.edge; ctx.lineWidth = 1; ctx.globalAlpha = 0.8
    for (const lane of lanes) { ctx.beginPath(); ctx.moveTo(sx(columns[0].x), sy(lane.y)); ctx.lineTo(sx(columns[columns.length - 1].x + COLUMN_END), sy(lane.y)); ctx.stroke() }
    ctx.globalAlpha = 0.35
    for (const column of columns.slice(2)) { ctx.beginPath(); ctx.moveTo(sx(column.x), sy(0)); ctx.lineTo(sx(column.x), sy(bottom)); ctx.stroke() }
    ctx.globalAlpha = 1
  }

  // ------------------------------------------- upper canvas: names, focus, drag

  private draw = () => { if (!this.frame) this.frame = requestAnimationFrame(this.render) }

  private render = (now: number) => {
    this.frame = 0
    if (!this.view || !this.map || !this.sizeKnown) return
    let busy = false
    if (this.planned) {
      const late = now - this.planned
      for (const actor of this.actors.values()) if (late > 0 && actor.start >= this.planned) actor.start += late
      if (this.flight && late > 0 && this.flight.start >= this.planned) this.flight.start += late
      this.planned = 0
    }
    if (this.flight) {
      const { from, to, start } = this.flight, t = clamp((now - start) / CAMERA_MS, 0, 1), k = ease(t)
      const zoom = from.zoom * (to.zoom / from.zoom) ** k
      this.camera = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, zoom }
      if (t < 1) busy = true
      else this.flight = null
      this.mapFollows()
    }
    for (const actor of this.actors.values()) {
      if (this.drag?.id === actor.id) continue
      const t = clamp((now - actor.start) / FLIGHT_MS, 0, 1), k = ease(t)
      actor.x = actor.fromX + (actor.toX - actor.fromX) * k
      actor.y = actor.fromY + (actor.toY - actor.fromY) * k
      actor.r = actor.fromR + (actor.toR - actor.fromR) * k
      if (t < 1) busy = true
      else if (actor.leaving) this.actors.delete(actor.id)
    }
    const ctx = this.top
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0)
    ctx.clearRect(0, 0, this.width, this.height)
    ctx.textBaseline = 'middle'
    if (this.focus) this.drawFocus(ctx, now)
    else this.drawMapNames(ctx)
    if (busy) this.draw()
  }

  private font(size: number, weight = 400) { return `${weight} ${size}px ${FONT}` }
  private text(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color = this.colors.ink) {
    ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = this.colors.paper; ctx.strokeText(text, x, y)
    ctx.fillStyle = color; ctx.fillText(text, x, y)
  }
  private shape(ctx: CanvasRenderingContext2D, node: GraphNodeData, x: number, y: number, r: number) {
    if (r * this.ratio > SPRITE_MAX) { this.sprites.paint(ctx, node, x, y, r); return }
    const sprite = this.sprites.get(node, r * this.ratio), size = sprite.width / this.ratio
    ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size)
  }
  private hub(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, r: number, strong = false) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = this.colors.hub; ctx.fill()
    ctx.strokeStyle = this.colors.hubEdge; ctx.lineWidth = strong ? 3 : 1.5; ctx.stroke()
    let size = clamp(r * 0.4, 9.5, 17), lines: string[] = []
    for (;; size -= 0.5) {
      ctx.font = this.font(size, 700)
      lines = wrapText(ctx, name, r * 1.75, 5)
      if (size <= 9.5 || (lines.length * size * 1.08 < r * 1.75 && lines.every(line => ctx.measureText(line).width < r * 1.9))) break
    }
    ctx.textAlign = 'center'
    lines.forEach((line, index) => this.text(ctx, line, x, y + (index - (lines.length - 1) / 2) * size * 1.08, this.colors.hubInk))
  }

  private drawMapNames(ctx: CanvasRenderingContext2D) {
    const { view, map } = this, { model, visibleIds } = view!, zoom = this.camera.zoom, grid = new LabelGrid()
    const moved = this.moved.get(this.mapMovesKey), big = view!.largeText ? 1.25 : 1
    if (map!.axis) { this.drawYears(ctx, map!); this.drawLaneNames(ctx, map!) }
    // Links of the entry under the pointer, or the one being moved.
    const lit = this.drag?.id ?? this.hover
    if (lit) this.drawLinks(ctx, lit, id => { const at = visibleIds.has(id) || map!.islands.some(item => item.id === id) ? this.home(id) : null; return at && (this.drag?.id === id ? this.actorAt(id) ?? at : at) }, 160)
    for (const island of map!.islands) {
      const at = moved?.get(island.id) ?? island, r = Math.max(6, island.hub * zoom)
      if (r >= 21) continue
      ctx.beginPath(); ctx.arc(this.sx(at.x), this.sy(at.y), r, 0, Math.PI * 2); ctx.fillStyle = this.colors.hub; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = this.colors.hubEdge; ctx.stroke()
    }
    for (const island of map!.islands) {
      const at = moved?.get(island.id) ?? island
      const x = this.sx(at.x), y = this.sy(at.y), r = Math.max(6, island.hub * zoom)
      if (x < -200 || y < -60 || x > this.width + 200 || y > this.height + 60) continue
      if (r < 21) {
        // Too small to hold its name: the name sits on the island instead.
        const size = 11 * big
        ctx.font = this.font(size, 700)
        const lines = wrapText(ctx, island.label, 96, 3), width = Math.max(...lines.map(line => ctx.measureText(line).width)), high = lines.length * size * 1.1
        if (!grid.claim(x - width / 2, y - high / 2, width, high)) continue
        ctx.textAlign = 'center'
        lines.forEach((line, index) => this.text(ctx, line, x, y + (index - (lines.length - 1) / 2) * size * 1.1, this.colors.hubInk))
      } else { this.hub(ctx, island.label, x, y, r); grid.claim(x - r, y - r, r * 2, r * 2) }
    }
    // Entry names appear as the map gets closer, the most prominent first.
    const spacious = !map!.axis && map!.places.length <= SPACIOUS_MAX
    if (spacious || zoom > (map!.axis ? 1.1 : 1.25)) {
      const size = clamp(9.5 + zoom, spacious ? 12 : 11, 13.5) * big
      ctx.font = this.font(size)
      ctx.textAlign = 'center'
      let left = 220
      // With room to spare, names also keep clear of the shapes.
      if (spacious) for (const place of map!.places) { const at = moved?.get(place.id) ?? place, r = drawnSize(place.r, zoom) * 0.8; grid.claim(this.sx(at.x) - r, this.sy(at.y) - r, r * 2, r * 2) }
      for (const index of this.paintOrder) {
        const place = map!.places[index]
        if (!visibleIds.has(place.id)) continue
        const at = moved?.get(place.id) ?? place, x = this.sx(at.x), y = this.sy(at.y)
        if (x < 0 || y < 0 || x > this.width || y > this.height) continue
        const name = shorten(ctx, nodeName(model.nodesById.get(place.id)!), 150), width = ctx.measureText(name).width, r = drawnSize(place.r, zoom)
        const spots = [[x, y + r + size * 0.75], ...(spacious ? [[x, y - r - size * 0.7], [x + r + 5 + width / 2, y], [x - r - 5 - width / 2, y]] : [])]
        const spot = spots.find(([nx, ny]) => grid.claim(nx - width / 2 - 3, ny - size * 0.6, width + 6, size * 1.2))
        if (!spot) continue
        this.text(ctx, name, spot[0], spot[1])
        if (!--left) break
      }
    }
    for (const actor of this.actors.values()) this.shape(ctx, actor.node, this.sx(actor.x), this.sy(actor.y), Math.max(1.2, drawnSize(actor.r, zoom)))
    if (this.hover && !this.drag) this.ring(ctx, this.hover, this.home(this.hover))
  }

  private actorAt(id: string) { const actor = this.actors.get(id); return actor ? { x: actor.x, y: actor.y, r: actor.r } : null }
  private ring(ctx: CanvasRenderingContext2D, id: string, at: { x: number; y: number; r: number } | null) {
    if (!at) return
    ctx.beginPath(); ctx.arc(this.sx(at.x), this.sy(at.y), Math.max(6, (this.focus || this.view!.model.nodesById.get(id)?.group === 'condition' ? at.r * this.camera.zoom : drawnSize(at.r, this.camera.zoom)) + 4), 0, Math.PI * 2)
    ctx.strokeStyle = this.colors.ink; ctx.lineWidth = 2; ctx.stroke()
  }

  private strokeFor(id: string, other: string) { return linkStyle(this.view!.model.links.get(id)?.get(other), this.colors.line) }
  private drawLinks(ctx: CanvasRenderingContext2D, id: string, where: (id: string) => { x: number; y: number } | null, limit: number) {
    const from = where(id), links = this.view!.model.links.get(id)
    if (!from || !links || links.size > limit) return
    ctx.lineWidth = 1.6; ctx.globalAlpha = 0.75
    for (const other of links.keys()) {
      const to = where(other)
      if (!to) continue
      const { color, dash } = this.strokeFor(id, other)
      ctx.strokeStyle = color; ctx.setLineDash(dash)
      ctx.beginPath(); ctx.moveTo(this.sx(from.x), this.sy(from.y)); ctx.lineTo(this.sx(to.x), this.sy(to.y)); ctx.stroke()
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1
  }

  private picked(actor: Actor): boolean {
    const { emphasis, model, focusId } = this.view!
    if (!emphasis || actor.id === focusId) return true
    if (emphasis.group && actor.node.group !== emphasis.group) return false
    return !emphasis.shared || (model.conditionsOf.get(actor.id) ?? []).some(id => id !== focusId && id !== actor.id)
  }

  private drawFocus(ctx: CanvasRenderingContext2D, now: number) {
    const { view, focus, origin } = this, { model, focusId, indirectIds } = view!, zoom = this.camera.zoom
    const center = this.actors.get(focusId!), big = view!.largeText ? 1.12 : 1
    const cx = this.sx(origin.x), cy = this.sy(origin.y)
    const shown = clamp((now - (center?.start ?? 0)) / 300, 0, 1)
    ctx.globalAlpha = shown
    if (focus!.axis) { this.paintAxis(ctx, focus!, 0, 0, this.camera); this.drawLaneNames(ctx, focus!); ctx.globalAlpha = shown }
    for (const wedge of focus!.wedges) {
      ctx.beginPath(); ctx.arc(cx, cy, wedge.outer * zoom, wedge.from + 0.012, wedge.to - 0.012); ctx.arc(cx, cy, wedge.inner * zoom, wedge.to - 0.012, wedge.from + 0.012, true); ctx.closePath()
      ctx.fillStyle = GROUP_META[wedge.group].color; ctx.globalAlpha = shown * (view!.dark ? 0.16 : 0.12); ctx.fill(); ctx.globalAlpha = shown
    }
    const lit = this.drag?.id ?? this.hover
    const litLinks = lit && lit !== focusId ? model.links.get(lit) : undefined
    if (center && focus!.spokes) {
      for (const actor of this.actors.values()) {
        if (actor.leaving || actor === center || indirectIds.has(actor.id) || !this.picked(actor)) continue
        const { color, dash } = this.strokeFor(focusId!, actor.id)
        ctx.strokeStyle = color; ctx.setLineDash(dash); ctx.lineWidth = lit === actor.id ? 2.4 : 1.2
        ctx.globalAlpha = shown * (lit && lit !== focusId ? lit === actor.id ? 1 : 0.18 : 0.5)
        ctx.beginPath(); ctx.moveTo(this.sx(center.x), this.sy(center.y)); ctx.lineTo(this.sx(actor.x), this.sy(actor.y)); ctx.stroke()
      }
      // Companies behind the products are tied to those products, never to the condition itself.
      ctx.lineWidth = 1; ctx.globalAlpha = shown * 0.45; ctx.strokeStyle = this.colors.muted; ctx.setLineDash([2, 4])
      for (const id of indirectIds) {
        const company = this.actors.get(id)
        if (!company || company.leaving || !this.picked(company)) continue
        for (const other of model.links.get(id)!.keys()) {
          const product = this.actors.get(other)
          if (!product || product.leaving || product === center) continue
          ctx.beginPath(); ctx.moveTo(this.sx(company.x), this.sy(company.y)); ctx.lineTo(this.sx(product.x), this.sy(product.y)); ctx.stroke()
        }
      }
      ctx.setLineDash([]); ctx.globalAlpha = 1
    }
    // The entry under the pointer shows its links to the others in view.
    if (lit && lit !== focusId) this.drawLinks(ctx, lit, id => { const actor = this.actors.get(id); return actor && !actor.leaving && (id !== focusId || !focus!.axis) ? actor : null }, 400)
    const emphasisOn = Boolean(view!.emphasis)
    for (const actor of this.actors.values()) {
      if (actor === center && !focus!.axis) continue
      const x = this.sx(actor.x), y = this.sy(actor.y), r = Math.max(1.6, actor.r * zoom)
      const faded = (emphasisOn && !this.picked(actor)) || (litLinks && lit !== actor.id && !litLinks.has(actor.id) && !focus!.spokes)
      ctx.globalAlpha = actor.leaving ? 1 - clamp((now - actor.start) / FLIGHT_MS, 0, 1) : faded ? 0.16 : now < actor.start ? 0.3 : 1
      this.shape(ctx, actor.node, x, y, r)
      if (indirectIds.has(actor.id) && !faded) { ctx.beginPath(); ctx.arc(x, y, r + 2, 0, Math.PI * 2); ctx.setLineDash([2, 2]); ctx.strokeStyle = this.colors.muted; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]) }
      if (actor.node.group === 'condition' && r > 4) { ctx.beginPath(); ctx.arc(x, y, r + 1, 0, Math.PI * 2); ctx.strokeStyle = this.colors.hubEdge; ctx.lineWidth = 1; ctx.stroke() }
    }
    ctx.globalAlpha = 1
    this.drawCaptions(ctx, now, lit, litLinks, big)
    if (focus!.axis) this.drawYears(ctx, focus!) // over the rows that scroll beneath it
    if (center && !focus!.axis) {
      const node = center.node, x = this.sx(center.x), y = this.sy(center.y), r = Math.max(9, center.r * zoom)
      if (node.group === 'condition') this.hub(ctx, nodeName(node), x, y, Math.max(26, r), true)
      else {
        // A shape in the middle with its name on it stays readable over the lines.
        this.shape(ctx, node, x, y, r)
        const size = clamp(14 * zoom, 12, 17) * big
        ctx.font = this.font(size, 700); ctx.textAlign = 'center'
        const lines = wrapText(ctx, nodeName(node), 190 * Math.max(0.8, zoom), 3)
        const right = focus!.bounds.y1 > -60 && focus!.spokes // the phone column has its name beside it
        if (right) { ctx.textAlign = 'left'; lines.forEach((line, index) => this.text(ctx, line, x + r + 10, y + (index - (lines.length - 1) / 2) * size * 1.1)) }
        else lines.forEach((line, index) => this.text(ctx, line, x, y + r + size * (0.8 + index * 1.1)))
      }
    }
    if (lit) this.ring(ctx, lit, this.actorAt(lit))
  }

  private drawCaptions(ctx: CanvasRenderingContext2D, now: number, lit: string | null, litLinks: Map<string, unknown> | undefined, big: number) {
    const { focus, origin, view } = this, zoom = this.camera.zoom, moved = this.movedHere()
    const wide = 200, pills = new LabelGrid()
    this.nameBoxes = []
    for (const caption of focus!.captions) {
      const actor = caption.id ? this.actors.get(caption.id) : undefined
      if (caption.id && (!actor || now < actor.start + FLIGHT_MS * 0.6)) continue
      // Names shrink less than the map, down to what one row can hold.
      const size = Math.min(caption.size * clamp(zoom, 0.84, 1.5), Math.max(caption.size * zoom, 18.5 * zoom)) * big
      if (size < 6.5) continue
      let x = this.sx(origin.x + caption.x), y = this.sy(origin.y + caption.y)
      const place = caption.id && !caption.leader && moved?.get(caption.id)
      if (place || (this.drag?.id === caption.id && caption.id && !caption.leader)) { x = this.sx(actor!.x) + (caption.align === 'right' ? -1 : 1) * 13 * zoom; y = this.sy(actor!.y) }
      const on = actor ? this.picked(actor) && (!litLinks || caption.id === lit || litLinks.has(caption.id!)) : !view!.emphasis?.group || caption.group === view!.emphasis.group
      ctx.globalAlpha = on ? 1 : 0.22
      ctx.font = this.font(size, caption.bold || caption.id === lit ? 700 : 400)
      ctx.textAlign = caption.align
      const words = !caption.id && caption.group === 'company' && view!.indirectIds.size ? caption.text.replace(SECTOR_TITLE.company, COMPANIES_BEHIND) : caption.text
      const text = caption.pill ? words : shorten(ctx, words, (focus!.axis ? 320 : wide) * zoom * big)
      if (caption.pill) {
        const width = ctx.measureText(text).width + 12
        // On a small screen the rings are closer together than their names.
        if (!pills.claim(x - width / 2, y - size * 0.75, width, size * 1.5)) continue
        ctx.fillStyle = this.colors.paper; ctx.globalAlpha *= 0.92
        ctx.beginPath(); roundedBox(ctx, x - width / 2, y - size * 0.75, width, size * 1.5, size); ctx.fill()
      }
      if (caption.leader && actor) {
        const reach = caption.x < 0 ? 1 : -1
        ctx.beginPath(); ctx.moveTo(x + reach * 4, y); ctx.lineTo(x + reach * 14 * zoom, y); ctx.lineTo(this.sx(actor.x), this.sy(actor.y))
        ctx.strokeStyle = GROUP_META[actor.node.group].color; ctx.lineWidth = caption.id === lit ? 1.8 : 0.8
        const alpha = ctx.globalAlpha; ctx.globalAlpha = alpha * (caption.id === lit ? 1 : 0.4); ctx.stroke(); ctx.globalAlpha = alpha
      }
      if (caption.id) {
        const long = ctx.measureText(text).width, high = Math.max(size * 0.65, Math.min(9, 9.25 * zoom)), x1 = caption.align === 'right' ? x - long : x
        this.nameBoxes.push({ id: caption.id, x1: x1 - 4, x2: x1 + long + 4, y1: y - high, y2: y + high })
      }
      this.text(ctx, text, x, y, caption.group ? this.sectionColor(caption.group) : this.colors.ink)
    }
    ctx.globalAlpha = 1
  }
  private sectionColor(group: NodeGroup) {
    const dark = this.view!.dark
    return ({ condition: dark ? '#d9a0ee' : '#7c1fb0', device: dark ? '#9bdc6c' : '#3a7317', pharmaceutical: dark ? '#8fb2ff' : '#1f52bd', procedure: dark ? '#ffa866' : '#a84a00', digital: dark ? '#f58ad0' : '#a9147c', trial: dark ? '#f5cf57' : '#7a5b00', company: dark ? '#b7c2d1' : '#475569' } as const)[group]
  }

  /** Years stay in view: under the last row, or along the bottom edge while rows continue below. */
  private yearsAt(place: Placement) {
    return Math.min(this.sy(place.axis!.bottom) + 13, this.height - (this.width < 620 ? 12 : 34))
  }
  private drawYears(ctx: CanvasRenderingContext2D, place: Placement) {
    const { columns } = place.axis!, zoom = this.camera.zoom, base = this.yearsAt(place)
    ctx.fillStyle = this.colors.paper; ctx.globalAlpha = 1; ctx.fillRect(0, base - 11, this.width, this.height - base + 11); ctx.globalAlpha = 1
    ctx.textAlign = 'center'; ctx.font = this.font(clamp(12 * zoom, 10, 13), 600)
    const every = columns[3].width * zoom < 30 ? columns[3].width * zoom < 15 ? 5 : 2 : 1
    columns.forEach((column, index) => {
      if (index > 1 && (Number(column.label) - 2006) % every) return
      const x = this.sx(column.x + column.width / 2)
      this.text(ctx, index === 1 && (every > 1 || zoom < 1.3) ? '≤2005' : column.label, x, base, this.colors.muted)
    })
  }
  /** Row names stay at the left edge while the map moves. */
  private drawLaneNames(ctx: CanvasRenderingContext2D, place: Placement) {
    const { columns, lanes } = place.axis!, zoom = this.camera.zoom, base = this.yearsAt(place)
    ctx.textAlign = 'left'
    for (const lane of lanes) {
      const y = this.sy(lane.y - lane.height + 13), size = clamp(12.5 * zoom, 11, 13.5)
      if (y < 4 || y > base - 14) continue
      ctx.font = this.font(size, 700)
      const x = Math.max(8, this.sx(columns[0].x)), width = ctx.measureText(lane.label).width
      ctx.fillStyle = this.colors.paper; ctx.globalAlpha = 0.8; ctx.fillRect(x - 3, y - size * 0.7, width + 6, size * 1.4); ctx.globalAlpha = 1
      ctx.fillStyle = this.sectionColor(lane.group); ctx.fillText(lane.label, x, y)
    }
  }

  // ------------------------------------------------------------------- pointer

  private hit(sx: number, sy: number, touch: boolean): string | null {
    if (!this.view || !this.map) return null
    const zoom = this.camera.zoom, reach = touch ? 20 : 7
    let best: string | null = null, distance = Infinity
    const near = (id: string, x: number, y: number, r: number) => {
      const away = Math.hypot(this.sx(x) - sx, this.sy(y) - sy) - r
      if (away < reach && away < distance) { best = id; distance = away }
    }
    if (this.focus) {
      for (const actor of this.actors.values()) if (!actor.leaving) near(actor.id, actor.x, actor.y, actor.r * zoom)
      if (best && distance < 3) return best
      // Names can be selected as well as shapes.
      return this.nameBoxes.find(box => sx > box.x1 && sx < box.x2 && sy > box.y1 && sy < box.y2)?.id ?? best
    }
    const moved = this.moved.get(this.mapMovesKey)
    for (const island of this.map.islands) {
      const at = moved?.get(island.id) ?? island, away = Math.hypot(this.sx(at.x) - sx, this.sy(at.y) - sy)
      if (this.view.model.nodesById.has(island.id) && away < Math.max(12, island.hub * zoom)) return island.id
    }
    // On a small screen single entries are too fine to touch, so the island answers.
    if (touch && zoom < 0.85) {
      const at = this.toWorld(sx, sy), island = this.map.islands.find(item => Math.hypot(item.x - at.x, item.y - at.y) < item.r)
      if (island?.id) return island.id
    }
    for (const place of this.map.places) if (this.view.visibleIds.has(place.id)) { const at = moved?.get(place.id) ?? place; near(place.id, at.x, at.y, drawnSize(place.r, zoom)) }
    return best
  }

  private point(event: PointerEvent | WheelEvent) { const box = this.box.getBoundingClientRect(); return { x: event.clientX - box.left, y: event.clientY - box.top } }

  private down = (event: PointerEvent) => {
    if (event.button > 0) return
    const at = this.point(event)
    this.pointers.set(event.pointerId, at)
    this.box.setPointerCapture(event.pointerId)
    this.flight = null
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()]
      if (this.press) { window.clearTimeout(this.press.hold); this.press = { ...this.press, moved: true, id: null, pinch: Math.hypot(a.x - b.x, a.y - b.y) } }
      if (this.drag) this.drop()
      return
    }
    const touch = event.pointerType === 'touch', id = this.hit(at.x, at.y, touch)
    // A finger pans; holding it on an entry picks the entry up.
    const hold = touch && id ? window.setTimeout(() => { if (this.press && !this.press.moved) { this.press.moved = true; this.lift(id, at); navigator.vibrate?.(12) } }, HOLD_MS) : 0
    this.press = { ...at, id, moved: false, hold, pinch: 0 }
  }

  private move = (event: PointerEvent) => {
    const at = this.point(event), before = this.pointers.get(event.pointerId)
    if (!before) { if (event.pointerType !== 'touch') this.point_at(this.hit(at.x, at.y, false), at); return }
    this.pointers.set(event.pointerId, at)
    const press = this.press
    if (!press) return
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()], pinch = Math.hypot(a.x - b.x, a.y - b.y)
      this.pan((at.x - before.x) / 2, (at.y - before.y) / 2)
      if (press.pinch) this.zoomAt(pinch / press.pinch, (a.x + b.x) / 2, (a.y + b.y) / 2)
      press.pinch = pinch
      return
    }
    if (this.drag) { this.carry(at); return }
    if (!press.moved && Math.hypot(at.x - press.x, at.y - press.y) < DRAG_START) return
    if (!press.moved) {
      press.moved = true
      window.clearTimeout(press.hold)
      if (event.pointerType !== 'touch' && press.id) { this.lift(press.id, { x: press.x, y: press.y }); this.carry(at); return }
    }
    this.box.style.cursor = 'grabbing'
    this.setTip(null)
    this.pan(at.x - before.x, at.y - before.y)
  }

  private pan(dx: number, dy: number) {
    this.userMoved = true
    this.camera = { ...this.camera, x: this.camera.x - dx / this.camera.zoom, y: this.camera.y - dy / this.camera.zoom }
    this.mapFollows(); this.draw()
  }

  private up = (event: PointerEvent) => {
    this.pointers.delete(event.pointerId)
    const press = this.press
    if (this.pointers.size) return
    this.press = null
    this.box.style.cursor = ''
    if (!press) return
    window.clearTimeout(press.hold)
    if (this.drag) { this.drop(); return }
    if (press.moved) return
    // The second half of a double click would land on whatever has just arrived there.
    const last = this.lastClick, again = event.timeStamp - last.at < 350 && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 8
    this.lastClick = { x: event.clientX, y: event.clientY, at: event.timeStamp }
    if (again) return
    if (press.id) this.handlers.onSelect(press.id)
    else if (this.focus) this.handlers.onBack()
  }
  private cancel = (event: PointerEvent) => {
    this.pointers.delete(event.pointerId)
    if (this.press) window.clearTimeout(this.press.hold)
    this.press = null
    if (this.drag) this.drop()
  }
  private leave = () => { if (!this.pointers.size) this.point_at(null, { x: 0, y: 0 }) }
  private wheel = (event: WheelEvent) => {
    event.preventDefault()
    const at = this.point(event)
    this.zoomAt(Math.exp(-clamp(event.deltaY * (event.deltaMode ? 16 : 1), -160, 160) * (event.ctrlKey ? 0.008 : 0.0022)), at.x, at.y)
  }

  /** Only the entry that is picked up moves. Its links stretch; everything else stays where it is. */
  private lift(id: string, at: { x: number; y: number }) {
    const place = this.actorAt(id) ?? this.home(id), pointer = this.toWorld(at.x, at.y)
    const node = this.view!.model.nodesById.get(id)
    if (!place || !node) return
    this.drag = { id, dx: place.x - pointer.x, dy: place.y - pointer.y }
    if (!this.focus) {
      if (node.group !== 'condition') this.actors.set(id, { id, node, ...place, fromX: place.x, fromY: place.y, fromR: place.r, toX: place.x, toY: place.y, toR: place.r, start: 0, leaving: false })
      this.paintMap()
    }
    this.setTip(null)
    this.box.style.cursor = 'grabbing'
    this.draw()
  }
  private carry(at: { x: number; y: number }) {
    const { id, dx, dy } = this.drag!, pointer = this.toWorld(at.x, at.y), x = pointer.x + dx, y = pointer.y + dy
    // In a focused view places are kept relative to the entry in the middle.
    const from = this.focus ? this.origin : { x: 0, y: 0 }
    this.movedHere(true)!.set(id, { x: x - from.x, y: y - from.y })
    const actor = this.actors.get(id)
    if (actor) Object.assign(actor, { x, y, fromX: x, fromY: y, toX: x, toY: y, start: 0 })
    this.draw()
  }
  private drop() {
    const { id } = this.drag!
    this.drag = null
    this.box.style.cursor = ''
    if (!this.focus) { this.paintMap(); window.setTimeout(() => { if (!this.focus && this.drag?.id !== id) { this.actors.delete(id); this.draw() } }, 250) }
    this.reportMoved()
    this.draw()
  }

  private point_at(id: string | null, at: { x: number; y: number }) {
    if (id !== this.hover) { this.hover = id; this.box.style.cursor = id ? 'pointer' : ''; this.draw() }
    this.setTip(id, at)
  }
  private setTip(id: string | null, at = { x: 0, y: 0 }) {
    if (!id) { this.hover = null; this.tip.hidden = true; return }
    const { model, focusId } = this.view!, node = model.nodesById.get(id)
    if (!node) return
    if (!this.noteCache.has(id)) this.noteCache.set(id, targetNote(model, node))
    const count = model.links.get(id)!.size, note = this.noteCache.get(id)
    const [name, detail] = this.tip.children.length ? this.tip.children : [this.tip.appendChild(document.createElement('strong')), this.tip.appendChild(document.createElement('span'))]
    name.textContent = nodeName(node)
    const conditions = (model.conditionsOf.get(id) ?? []).filter(item => item !== id).map(item => model.nodesById.get(item)!).map(item => (item.entity.type === 'condition' && item.entity.abbreviation) || item.label)
    detail.textContent = [
      SECTOR_TITLE[node.group].replace(/ies$/, 'y').replace(/s$/, ''), note || (node.group === 'company' ? '' : conditions.join(' · ')),
      node.timelineDate?.slice(0, 7), id === focusId ? '' : `${count} ${count === 1 ? 'connection' : 'connections'}`,
    ].filter(Boolean).join(' · ')
    this.tip.hidden = false
    const right = at.x > this.width - 270, low = at.y > this.height - 90
    this.tip.style.transform = `translate(${at.x + (right ? -12 : 14)}px,${at.y + (low ? -12 : 16)}px) translate(${right ? '-100%' : '0'},${low ? '-100%' : '0'})`
  }

  /** For tests: where an entry is on the page. */
  whereIs(id: string) {
    const at = this.focus ? this.actorAt(id) : this.home(id), box = this.box.getBoundingClientRect()
    return at ? { x: this.sx(at.x) + box.left, y: this.sy(at.y) + box.top } : null
  }
  get state() { return { camera: this.camera, actors: this.actors.size, focus: Boolean(this.focus), busy: Boolean(this.flight || this.frame), moved: this.movedHere()?.size ?? 0 } }
}
const COLUMN_END = 46
