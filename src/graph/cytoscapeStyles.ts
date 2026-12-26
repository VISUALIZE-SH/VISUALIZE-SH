// Builds the Cytoscape stylesheet from the shared palette. Sizes, label breaks
// and font sizes come from the scene (scene.ts), so a style never needs a
// measured label. The `.faded` / `.sel` / `.hl` classes drive the selection focus.
//
// Typed as `any[]` on purpose: the style values use data() expressions that
// don't line up cleanly across @types/cytoscape versions, and Cytoscape accepts
// a plain {selector, style}[] at runtime.
import { GROUP_META, GROUP_ORDER } from './palette'

interface StylesheetOptions {
  darkMode?: boolean
  /** True once the web font can be drawn; the changed family makes Cytoscape redraw its labels. */
  fontReady?: boolean
}

const FONT = '"Source Sans 3", "Source Sans Pro", "Open Sans", Helvetica, Arial, sans-serif'
const ALERT = '#d92d20'

export function buildStylesheet({ darkMode = false, fontReady = false }: StylesheetOptions = {}): any[] {
  const ink = darkMode ? '#f8f3fa' : '#110318'
  const outline = darkMode ? '#09070c' : '#ffffff'
  const edge = darkMode ? '#665b70' : '#d2d3db'
  const membership = darkMode ? '#b987d1' : '#9859b5'
  const muted = darkMode ? '#b6aabd' : '#5d5866'
  const styles: any[] = [
    {
      selector: 'node',
      style: {
        width: 'data(w)',
        height: 'data(h)',
        label: 'data(label)',
        'font-size': 'data(font)',
        'text-max-width': 'data(wrap)',
        'font-family': fontReady ? FONT : FONT.replace('"Source Sans 3", ', ''),
        color: ink,
        'text-wrap': 'wrap',
        'text-valign': 'bottom',
        'text-halign': 'center',
        'text-margin-y': 4,
        'line-height': 1.1,
        'background-color': '#9aa0aa',
        'border-width': 1,
        'border-color': darkMode ? 'rgba(255,255,255,0.38)' : 'rgba(0,0,0,0.18)',
        'text-outline-color': outline,
        'text-outline-width': 2,
        'min-zoomed-font-size': 5,
        'overlay-opacity': 0,
        'z-index': 100,
      },
    },
    {
      selector: 'edge',
      style: {
        width: 1.3,
        'curve-style': 'bezier',
        'line-color': edge,
        'target-arrow-color': edge,
        'target-arrow-shape': 'triangle',
        'arrow-scale': 0.6,
        opacity: 0.45,
        'overlay-opacity': 0,
        'z-index': 50,
      },
    },
  ]
  for (const [group, meta] of Object.entries(GROUP_META)) {
    styles.push(
      { selector: `node[group = "${group}"]`, style: { 'background-color': meta.color } },
      { selector: `node[kind = "cluster"][group = "${group}"]`, style: { 'border-color': meta.color } },
      { selector: `node[kind = "entity"][group = "${group}"]`, style: { shape: meta.shape } },
    )
  }
  styles.push(
    { selector: 'node[?shared]', style: { 'font-weight': 600 } },
    // Dashed border for draft (uncurated) entries.
    { selector: 'node[?isDraft]', style: { 'border-width': 2, 'border-style': 'dashed', 'border-color': ink } },
    // Halted trials and retired or recalled therapies stay visible with a red outline.
    { selector: 'node[?isHalted], node[?isRetired]', style: { 'border-width': 4, 'border-style': 'solid', 'border-color': ALERT } },
    {
      selector: 'node[kind = "hub"]',
      style: {
        shape: 'ellipse', 'background-color': darkMode ? '#33213e' : '#ead9f2', 'border-width': 2, 'border-color': membership,
        color: darkMode ? '#ead8f5' : '#48135f', 'font-weight': 700, 'text-valign': 'center', 'text-margin-y': 0, 'min-zoomed-font-size': 0, 'z-index': 300,
      },
    },
    {
      selector: 'node[kind = "cluster"]',
      style: {
        shape: 'ellipse', 'background-opacity': darkMode ? 0.42 : 0.3, 'border-width': 2.5, 'border-opacity': 0.9,
        'font-weight': 600, 'text-valign': 'center', 'text-margin-y': 0, 'min-zoomed-font-size': 0, 'z-index': 200,
      },
    },
    { selector: 'node[kind = "cluster"][!group]', style: { 'background-opacity': 0, 'border-color': muted } },
    {
      // A mixed cluster shows how much of it each entity type makes up.
      selector: 'node[?mixed]',
      style: {
        'pie-size': '100%',
        ...Object.fromEntries(GROUP_ORDER.flatMap((group, index) => [
          [`pie-${index + 1}-background-color`, GROUP_META[group].color],
          [`pie-${index + 1}-background-size`, `data(mix${index})`],
          [`pie-${index + 1}-background-opacity`, darkMode ? 0.42 : 0.3],
        ])),
      },
    },
    {
      selector: 'node[kind = "panel"]',
      style: {
        shape: 'round-rectangle', 'corner-radius': 28, 'background-color': darkMode ? '#17111c' : '#fbf9fd', 'background-opacity': 0.96,
        'border-width': 2, 'border-color': membership, 'border-opacity': 0.55, 'font-weight': 700, color: darkMode ? '#ead8f5' : '#48135f',
        'text-valign': 'top', 'text-margin-y': 'data(titleOffset)', 'min-zoomed-font-size': 0,
        // Compared by z-index with the lines too, so links between entries stay visible on top of a panel.
        'z-index-compare': 'manual', 'z-index': 'data(depth)',
      },
    },
    {
      selector: 'node[kind = "close"]',
      style: {
        shape: 'ellipse', 'background-color': darkMode ? '#33213e' : '#ead9f2', 'border-width': 2, 'border-color': membership,
        'text-valign': 'center', 'text-margin-y': 0, 'text-outline-width': 0, 'font-weight': 700, 'min-zoomed-font-size': 0, 'z-index': 400,
      },
    },
    {
      selector: 'node[kind = "axis"]',
      style: { shape: 'rectangle', 'background-color': darkMode ? '#584b63' : '#d6cee0', 'border-width': 0, color: muted, 'font-weight': 600, 'text-margin-y': 10, 'min-zoomed-font-size': 0, 'z-index': 0, events: 'no' },
    },
    { selector: 'edge[kind = "link"]', style: { 'curve-style': 'straight', 'target-arrow-shape': 'none', 'line-color': membership, opacity: 0.3, width: 2, 'z-index': 5, events: 'no' } },
    {
      selector: 'edge[kind = "bundle"]',
      style: {
        'line-color': membership, 'target-arrow-shape': 'none', opacity: 0.9, width: 3, label: 'data(label)', 'font-size': 20, 'font-weight': 700, color: ink,
        'text-background-color': outline, 'text-background-opacity': 0.9, 'text-background-padding': 4, 'text-background-shape': 'round-rectangle', 'min-zoomed-font-size': 0, 'z-index': 500,
      },
    },
    { selector: 'edge[relationship = "treats"], edge[relationship = "investigated_for"]', style: { 'line-color': membership, 'target-arrow-color': membership, opacity: 0.55, width: 1.7 } },
    { selector: 'edge[relationship = "used_in"]', style: { 'line-color': '#3a9294', 'target-arrow-color': '#3a9294', opacity: 0.55 } },
    { selector: 'edge[relationship = "invested_in"], edge[relationship = "acquired"], edge[relationship = "option_to_acquire"], edge[relationship = "portfolio_includes"], edge[relationship = "terminated_acquisition"]', style: { 'line-color': '#b68a37', 'target-arrow-color': '#b68a37', 'line-style': 'dotted', opacity: 0.65, width: 2 } },
    { selector: 'edge[?isDraft]', style: { 'line-style': 'dashed' } },
    { selector: 'edge[relationship = "investigated_for"], edge[relationship = "option_to_acquire"], edge[relationship = "terminated_acquisition"]', style: { 'line-style': 'dotted' } },
    { selector: 'node.faded', style: { opacity: 0.3 } },
    { selector: 'edge.faded', style: { opacity: 0.06 } },
    // Selected entry: stronger border and label, always readable and on top.
    { selector: 'node.sel', style: { 'border-width': 4, 'border-color': ink, 'font-weight': 700, 'text-outline-width': 3, 'min-zoomed-font-size': 0, 'z-index': 9999 } },
    // Keep the lifecycle alert visible on a selected entry.
    { selector: 'node.sel[?isHalted], node.sel[?isRetired]', style: { 'border-color': ALERT } },
    // Topic matches: the gold halo echoes the Pulse treatment and stays distinct from a selection.
    { selector: 'node.news-hit', style: { 'border-width': 4, 'border-color': '#ffd358', 'font-weight': 700, 'text-outline-width': 3, 'min-zoomed-font-size': 0, 'z-index': 9999 } },
    { selector: 'edge.hl', style: { width: 2.7, opacity: 1, 'z-index': 500 } },
    { selector: 'edge.hl[kind = "relation"][relationship != "treats"][relationship != "investigated_for"]', style: { 'line-color': darkMode ? '#c8b9d0' : '#5b5d66', 'target-arrow-color': darkMode ? '#c8b9d0' : '#5b5d66' } },
  )
  return styles
}
