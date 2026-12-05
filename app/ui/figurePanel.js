// Adding views to the figure composer (figure.js) as panels.
import { Figure, mountComposer } from '../figure.js';
import { LOOK } from '../look.js';
import { $, S, download, toast, v, withBusy } from './core.js';
import { withDpi } from './image.js';
import { hasContent, viewPicture } from './labels.js';
import { redraw } from './lookPanel.js';
import { methodsText } from './methods.js';

// ------------------------------------------------------------ the figure composer
export const fig = new Figure();
export const figUI = mountComposer(fig, $('figure'), { capture: p => capturePanel(p), download, toast, withBusy, withDpi });
export const figCount = () => ($('figCount').textContent = fig.panels.length || '');
function panelName() {
  if (S.mode === 'atoms') return S.st?.name || 'structure';
  if (S.mode === 'tiles') return `${v.data?.name} tiling`;
  if (S.mode === 'net') return `${v.data?.name} net`;
  if (S.viewKind === 'surface') return `${S.cry?.name} ${S.cry?.families[S.surf.fam].label} surface`;
  return `${S.cry?.name} crystal`;
}
// the current view as a panel: a 2400-px image, vector shapes and its label context
export async function capturePanel(aspect) {
  if (!hasContent()) { toast('Nothing to add: set up a view first.'); return null; }
  aspect = aspect || ($('view').clientWidth / $('view').clientHeight);
  const w = 2400, h = Math.round(2400 / aspect);
  return withBusy('Adding the view to the figure', async () => {
    const pic = viewPicture(w, h, { vector: true, transparent: true });
    // the image version, with a transparent background so it sits on the figure's
    const oldT = LOOK.transparent; LOOK.transparent = true; redraw();
    v.fitContent = true; const clear = v.renderImage(w, h); v.fitContent = false; LOOK.transparent = oldT; redraw();
    const thumbC = document.createElement('canvas'); thumbC.width = 128; thumbC.height = Math.round(128 / aspect);
    const im = new Image(); im.src = clear; await im.decode(); thumbC.getContext('2d').drawImage(im, 0, 0, thumbC.width, thumbC.height);
    const across = pic.ctx.len ? `${(pic.ctx.len * pic.ctx.W / 10).toFixed(1)} nm across` : '';
    return { name: panelName(), mode: S.mode, aspect, raster: clear, thumb: thumbC.toDataURL(), prims: pic.raw.prims, W: pic.raw.W, H: pic.raw.H, ctx: pic.ctx,
      render: S.mode === 'tiles' || (S.mode === 'crystal' && S.viewKind === 'shape') ? 'vector' : 'image', caption: '', across, methods: methodsText() };
  });
}
$('addPanel').onclick = async () => {
  const p = await capturePanel(fig.panelAspect());
  if (p) { fig.panels.push(p); figUI.refresh(); figCount(); toast(`Added as panel ${String.fromCharCode(97 + fig.panels.length - 1)} — open Figure to arrange`); }
};
$('openFigure').onclick = () => { figUI.refresh(); $('figure').hidden = false; $('figure').focus(); };
new MutationObserver(figCount).observe($('figure'), { attributes: true, attributeFilter: ['hidden'] });
