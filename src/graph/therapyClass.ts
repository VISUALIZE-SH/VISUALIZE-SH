import type { GraphNodeData } from '../types/entities'

/**
 * Presentation-only device and drug classes, used to break a large Atlas
 * cluster into smaller ones. The class is read from the recorded category text
 * (plus the name for drugs, and where a category is missing or says only "mitral repair"); it is not a clinical claim and is
 * never written to the data. The first matching rule wins, so specific wording
 * comes before general wording.
 */
const DEVICE_RULES: [string, RegExp][] = [
  ['Embolic protection', /embolic|deflect/],
  ['LAA closure', /\blaa\b|appendage/],
  ['Interatrial shunts', /shunt/],
  ['Septal and duct occluders', /occluder|\bpfo\b|\basd\b|\bpda\b|\bvsd\b|ductus|septal (defect|closure|patch)|paravalvular leak/],
  ['Septal reduction', /septal (myotomy|radiofrequency)|myotomy/],
  ['Decongestion', /ultrafiltration|decongest|peritoneal|fluid removal|renal catheter|vena cava flow/],
  ['Procedure accessories', /\badjunct|robot for|access and closure|femoral closure|pacing (sleeve|guidewire)|guidewire|sensing\/pacing|docking|pericardiotomy|mesh sleeve|leaflet scoring/],
  ['Edge-to-edge repair', /edge-to-edge|\bteer\b|chordal-grasping repair|jensclip/],
  ['Balloon valvuloplasty', /valvuloplast|commissurotomy|scoring/],
  ['Annuloplasty', /annuloplast|annular cinching|cerclage|trialign|(mitral|tricuspid) (ring|band)|transannular/],
  ['Ventricular assist', /ventricular assist|lvad|lvas\b|lv assist|cardiac assist|heart assist|assist pump|counterpulsation|ventricular support/],
  ['Ventricular reshaping', /ventricular (reshap|reconstruct|restraint|partition|reduction|device)|elastic (ventricular|diastolic)|lv restoration|diastolic-assist|hydrogel|alginate|papillary|bioabsorbable scaffold/],
  ['Nerve and electrical therapy', /nerve|vag(us|al)|barorefl|carotid sinus|neuromod|denervat|\bpadn\b|contractility|pulse generator|pacing|diaphragm|microcurrent|stimulat|\bavim\b/],
  ['Sensors and monitors', /sensor|monitor|assessment|\bmeasur|analy[sz]er|fluid|assay|\btest\b|physiology|lv filling|left ventricular filling/],
  ['Transcatheter valves', /transcatheter[- ]([a-z]+[- ]+)*(valve|replacement|bioprosthesis|prosthesis)\b(?! anchored| repair)|\b(tavr|tavi|tmvr|ttvr|tpvr)\b|bicaval|caval valve|cross-caval|transapical aortic|transseptal .*(replacement|bioprosthesis)|orthotopic|mitral valved stent|hemi-valve|transfemoral valve|xplore-2|self-expanding (transcatheter |polymeric )?.*valve|(mitral|tricuspid) replacement (valve|system)|injectable stented/],
  ['Surgical valves and conduits', /mechanical|(tissue|heart) valve\b|surgical (aortic|mitral|pulmonary|extracellular).*valve|valved (conduit|graft)/],
  ['Chordal, leaflet and coaptation repair', /chord|leaflet|spacer|coaptation|mitral repair|tricuspid repair|mitral implant|flow optimiser|coapt|leafix|cusp/],
  ['Surgical valves and conduits', /surgical|mechanical|bioprosthe|conduit|allograft|autograft|heart valve|tissue valve|stentless|sutureless|valve scaffold|valved graft|prosthetic|(mitral|pulmonary) valve/],
]

const DRUG_RULES: [string, RegExp][] = [
  ['Cell therapies', /(?<!giant )\bcells?\b|\bmsc\b|myoblast|cellular|cardiosphere|myocardium|cardiomyocyte/],
  ['Gene and RNA therapies', /gene (therapy|replacement|transfer|editing)|rna interference|\baav|mrna|sirna|antisense|silencer|plasmid|microrna|mirna|oligonucleotide/],
  ['Antibodies, peptides and proteins', /antibod|immunoglob|interferon|cytokine|erythropoietin|fusion protein|vaccine|peptide|relaxin(?! receptor)|mab\b|tide\b|cept\b|poetin|neuregulin|anakinra|colony-stimulating/],
]

export const OTHER_CLASS: Record<string, string> = {
  device: 'Other devices', pharmaceutical: 'Other drugs',
}

const GENERIC_CATEGORY = /^(transcatheter |percutaneous )?(mitral|tricuspid)( valve)? repair$/i

/** Display class of a device or drug; undefined for groups that have no classes. */
export function therapyClass(node: GraphNodeData): string | undefined {
  const rules = node.group === 'device' ? DEVICE_RULES : node.group === 'pharmaceutical' ? DRUG_RULES : undefined
  if (!rules) return undefined
  const category = node.category ?? ''
  const text = (node.group === 'pharmaceutical' || !category || GENERIC_CATEGORY.test(category) ? `${category} ${node.label}` : category).toLowerCase()
  return rules.find(([, pattern]) => pattern.test(text))?.[0] ?? OTHER_CLASS[node.group]
}
