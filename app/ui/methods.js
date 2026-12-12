// A draft methods paragraph for the supporting information.
import { $, S, v } from './core.js';
import { shownPores } from './atoms.js';
import { shownApertures } from './apertures.js';

// ------------------------------------------------------------ methods text for the supporting information
// A draft methods paragraph for the supporting information, describing the current view.
// References are named briefly; full entries are in docs/REFERENCES.md.
export function methodsText({ all = false } = {}) {
  if (all) return allText();
  const proj = v.camera.ortho ? 'an orthographic projection' : 'a perspective projection';
  const tool = 'mof-tiler (https://github.com/PolyNicolaas/mof-tiler)';
  if (S.mode === 'tiles' && v.data) {
    const types = v.data.types.map(t => t.symbol).join(', ');
    // the net's RCSR symbol when the engine matched one ("SingleNodes: fcu")
    const net = (v.data.net || '').split(':').pop().trim();
    return `The underlying net of ${v.data.name}${net && !/unknown|^UNKNOWN/i.test(net) ? `, ${net} (RCSR symbol; O'Keeffe et al., 2008),` : ''} was identified with CrystalNets.jl (Zoubritzky and Coudert, 2022) and its natural tiling ` +
      `(Blatov, Delgado-Friedrichs, O'Keeffe and Proserpio, 2007) was computed with ${tool}. The tiling has the signature ${v.data.signature} ` +
      `and the tile types ${types}. ${v.opts.shrink < 0.995 ? `Tiles are drawn shrunk to ${Math.round(v.opts.shrink * 100)}% about their centres` : 'Tiles are drawn full size'}` +
      `${v.opts.showAtoms && S.st ? `${v.opts.tileOpacity < 1 ? ', see-through,' : ''} with the framework atoms inside them` : ''}, with ${proj}.` + poresSentence(v.opts.showAtoms) + aperturesSentence() + cageCrystalSentence() + sectionSentence();
  }
  if (S.mode === 'crystal' && S.viewKind === 'surface' && S.surf?.slab) {
    const f = S.cry.families[S.surf.fam], t = S.surf.terms[S.surf.termIndex];
    return `The ${f.label} surface of ${S.cry.name} was cut with ${tool} keeping nodes and linkers whole (building units split at metal–ligand bonds). ` +
      `The termination shown (${t.label}) breaks ${S.surf.slab.totalPerNm2.toFixed(2)} bonds per nm² of surface. Drawn with ${proj}.`;
  }
  if (S.mode === 'crystal' && S.cry?.shape) {
    const model = document.querySelector('input[name=cryModel]:checked').value;
    const tot = S.cry.shape.areaByFamily.reduce((a, b) => a + b, 0);
    const pc = i => 100 * S.cry.shape.areaByFamily[i] / tot;
    const faces = S.cry.order.filter(i => pc(i) > 1e-3).map(i => `${S.cry.families[i].label} (${pc(i) < 0.5 ? 'less than 1%' : pc(i).toFixed(0) + '%'} of the surface)`).join(', ');
    const changed = S.cry.families.filter((f, i) => Math.abs(S.cry.mult[i] - 1) > 1e-6).map(f => `${f.label} ×${+S.cry.mult[S.cry.families.indexOf(f)].toPrecision(2)}`);
    const n = S.cry.contrast ?? 1;
    return `The crystal shape of ${S.cry.name} was predicted with ${tool} from ${S.cry.what} as the steady-state growth shape of face families up to Miller index ${$('cryMax').value}: ` +
      `the kinetic Wulff (Frank–Chernov) construction, in which each face lies at a distance from the centre proportional to its growth rate (Wulff, 1901; Chernov, 1963), ` +
      `with growth rates ${model === 'bfdh' ? 'proportional to 1/d_hkl, including systematic absences (Donnay and Harker, 1937)' : 'estimated from the number of framework links made per growth slice, an attachment-energy measure (Hartman and Perdok, 1955; Hartman and Bennema, 1980)'}` +
      `${Math.abs(n - 1) > 1e-6 ? ` raised to the power ${+n.toPrecision(2)}` : ''}` +
      `${changed.length ? `, adjusted for ${changed.join(', ')}` : ''}. The predicted crystal is bounded by ${faces}. ` +
      `The shape is that of a single, untwinned crystal grown at constant relative rates; twinned and defect-driven shapes are not modelled.`;
  }
  if (S.mode === 'net' && v.data?.nets) return `The underlying net of ${v.data.name} was identified with CrystalNets.jl (Zoubritzky and Coudert, 2022) and drawn with ${tool} next to its reference embedding, with ${proj}.`;
  if (S.mode === 'atoms' && S.st) {
    const pores = poresSentence(true);
    return `The structure of ${S.st.name} is drawn with ${tool} from its CIF${S.st.history?.length ? ` after ${S.st.history.length} recorded clean-up edits (listed in the exported CIF)` : ''}, with ${proj}.${pores}${sectionSentence()}`;
  }
  return '';
}

// one paragraph per part of the work open now: the structure, its tiling, its crystal
// (each as it is set up, whichever mode is on screen)
function allText() {
  const was = S.mode, out = [];
  const one = m => { S.mode = m; const t = methodsText(); if (t && !out.includes(t)) out.push(t); };
  try {
    if (S.st) one('atoms');
    if (v.data) one('tiles');
    if (S.cry?.shape) { const vk = S.viewKind; S.viewKind = 'shape'; one('crystal'); S.viewKind = vk; if (S.surf?.slab) one('crystal'); }
  } finally { S.mode = was; }
  return out.join('\n\n');
}
// a crystal built from cages (Tiles mode with a crystal shape as the clip)
function cageCrystalSentence() {
  if (!v.opts.clipShape) return '';
  return ` The tiles shown are those whose centres lie inside the predicted crystal shape${S.cry ? ` of ${S.cry.name}` : ''}, scaled to the tiling${v.opts.cutFront ? ', cut open in front of the centre to show the inside' : ''}.`;
}
// a cutaway
function sectionSentence() {
  if (!v.section) return '';
  return ' Atoms, pores and tiles in front of a cutting plane are removed to show one layer.';
}
// the apertures sentence, when windows are drawn
function aperturesSentence() {
  const a = shownApertures();
  const kinds = a ? a.kinds.filter((_, i) => !a.hidden.includes(i)) : [];
  if (!kinds.length) return '';
  const list = kinds.map(k => `${k.ring}-ring windows, ${k.d.toFixed(1)} Å (spans ${k.long.toFixed(1)} × ${k.short.toFixed(1)} Å, ${k.area.toFixed(0)} Å²)`).join('; ');
  const how = a.style === 'opening' ? 'as their free opening, flat in the shared face'
    : 'as pipes whose diameter is the pore-limiting diameter, centred at the narrowest point and joining the two tiles';
  return ` Windows between neighbouring tiles are drawn ${how}. Each window's free opening is the region of the shared face, inside its ring, clear of the atoms' van der Waals surfaces (Bondi radii, rigid framework). ` +
    `Sizes give the largest sphere that passes through (pore-limiting diameter), the widest and narrowest spans of the opening swept by a 1 Å probe, and the free area: ${list}.` +
    (a.necks ? ' Each window is joined by a tapered pipe to the largest pore of the tiles on either side.' : '');
}
// the pores sentence, when pores are drawn (and atoms are, so the pores are seen)
function poresSentence(atomsShown) {
  const p = atomsShown ? shownPores() : null;
  return p && p.kinds.length ? ` Pores are drawn as the largest spheres that fit between the atoms' van der Waals surfaces (Bondi radii; found on a ${p.spacing.toFixed(2)} Å grid and refined off it): ` +
    p.kinds.map(k => `${k.d.toFixed(1)} Å (${k.count} per cell)`).join(', ') + '.' : '';
}
