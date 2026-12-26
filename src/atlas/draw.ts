import { GROUP_META, type GroupShape } from '../graph/palette'
import type { GraphNodeData } from '../types/entities'

export const FONT = '"Source Sans 3", "Source Sans Pro", "Open Sans", Helvetica, Arial, sans-serif'

export interface Theme { ink: string; paper: string; muted: string; hub: string; hubEdge: string; hubInk: string; line: string; edge: string; alert: string; shapeEdge: string }
export const themeColors = (dark: boolean): Theme => dark
  ? { ink: '#f8f3fa', paper: '#09070b', muted: '#b6aabd', hub: '#33213e', hubEdge: '#b987d1', hubInk: '#ead8f5', line: '#b987d1', edge: '#51445c', alert: '#ff6b5f', shapeEdge: 'rgba(255,255,255,.45)' }
  : { ink: '#110318', paper: '#f7f4f9', muted: '#5d5866', hub: '#ead9f2', hubEdge: '#9859b5', hubInk: '#48135f', line: '#9859b5', edge: '#d6cee0', alert: '#d92d20', shapeEdge: 'rgba(0,0,0,.28)' }

/** Older browsers have no rounded rectangles on a canvas; square corners do there. */
export function roundedBox(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  if (ctx.roundRect) ctx.roundRect(x, y, width, height, radius)
  else ctx.rect(x, y, width, height)
}

function outline(ctx: CanvasRenderingContext2D, shape: GroupShape, x: number, y: number, r: number) {
  const corners = (count: number, turn: number, inner = 1) => {
    for (let index = 0; index < count; index++) {
      const angle = turn + index / count * Math.PI * 2, reach = index % 2 ? r * inner : r
      if (index) ctx.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach)
      else ctx.moveTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach)
    }
    ctx.closePath()
  }
  ctx.beginPath()
  if (shape === 'ellipse') ctx.arc(x, y, r, 0, Math.PI * 2)
  else if (shape === 'hexagon') corners(6, 0)
  else if (shape === 'diamond') corners(4, 0)
  else if (shape === 'star') corners(10, -Math.PI / 2, 0.5)
  else if (shape === 'round-triangle') corners(3, -Math.PI / 2)
  else if (shape === 'round-rectangle') roundedBox(ctx, x - r * 0.86, y - r * 0.76, r * 1.72, r * 1.52, r * 0.4)
  else ctx.rect(x - r * 0.78, y - r * 0.78, r * 1.56, r * 1.56)
}

export const SPRITE_MAX = 24

/** Small pictures of each kind of entry, drawn once per size and reused. */
export class Sprites {
  private cache = new Map<string, HTMLCanvasElement>()
  constructor(private colors: Theme) {}

  get(node: GraphNodeData, radius: number): HTMLCanvasElement {
    const alert = node.isHalted || node.isRetired
    const size = Math.max(1, Math.round(radius * 2) / 2)
    const key = `${node.group}${alert ? '!' : node.isDraft ? '-' : ''}${size}`
    let sprite = this.cache.get(key)
    if (!sprite) {
      sprite = document.createElement('canvas')
      sprite.width = sprite.height = Math.ceil(size * 2 + 6)
      this.paint(sprite.getContext('2d')!, node, sprite.width / 2, sprite.width / 2, size)
      this.cache.set(key, sprite)
    }
    return sprite
  }

  /** Draws the shape itself. Large shapes are few and are never kept as pictures. */
  paint(ctx: CanvasRenderingContext2D, node: GraphNodeData, x: number, y: number, size: number) {
    const meta = GROUP_META[node.group]
    outline(ctx, meta.shape, x, y, size * (meta.shape === 'star' ? 1.12 : 1))
    ctx.fillStyle = meta.color
    ctx.fill()
    if (node.isHalted || node.isRetired) { ctx.strokeStyle = this.colors.alert; ctx.lineWidth = Math.max(1, size * 0.32); ctx.stroke() }
    else if (node.isDraft && size > 5) { ctx.strokeStyle = this.colors.ink; ctx.setLineDash([size * 0.4, size * 0.3]); ctx.lineWidth = Math.max(1, size * 0.16); ctx.stroke(); ctx.setLineDash([]) }
    else if (size > 3.5) { ctx.strokeStyle = this.colors.shapeEdge; ctx.lineWidth = Math.max(0.6, size * 0.09); ctx.stroke() }
  }
}

/** Break a name over a few lines of at most `width` pixels. */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, width: number, lines: number): string[] {
  const out: string[] = []
  for (const word of text.split(' ')) {
    const last = out[out.length - 1]
    if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= width) out[out.length - 1] = `${last} ${word}`
    else out.push(word)
  }
  if (out.length <= lines) return out
  return [...out.slice(0, lines - 1), `${out[lines - 1]}…`]
}

export function shorten(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text
  let low = 1, high = text.length
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (ctx.measureText(`${text.slice(0, middle)}…`).width <= width) low = middle
    else high = middle - 1
  }
  return `${text.slice(0, low).trimEnd()}…`
}

/** Keeps names apart: a name is drawn only where its box is still free. */
export class LabelGrid {
  private rows = new Map<number, [number, number][]>()
  claim(x: number, y: number, width: number, height: number): boolean {
    const first = Math.floor(y / 8), last = Math.floor((y + height) / 8)
    for (let row = first; row <= last; row++) for (const [from, to] of this.rows.get(row) ?? []) if (x < to && x + width > from) return false
    for (let row = first; row <= last; row++) {
      const taken = this.rows.get(row)
      if (taken) taken.push([x, x + width])
      else this.rows.set(row, [[x, x + width]])
    }
    return true
  }
}
