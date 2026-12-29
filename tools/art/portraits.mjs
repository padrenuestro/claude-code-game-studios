// Photographs both fighters for the HUD: node tools/art/portraits.mjs <dev server url> <out dir>  (writes PNGs)
import { createRequire } from 'node:module'; const { chromium } = createRequire('/')('playwright');
const [,, url, out] = process.argv; const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 640, height: 640 } }); await p.goto(`${url}/?manual=1&scene=fight&q=high`); await p.waitForFunction('window.game && window.game.step', null, { timeout: 60000 });
await p.addStyleTag({ content: '.hud,.controls,.menus,.lesson,.loader{display:none!important}' });
for (const [i, id] of ['kael', 'taro'].entries()) {
  await p.evaluate(([i, id]) => {
    const v = game.app.view; if (!window.once) { game.app.ai = null; game.step(330, false); window.once = 1; } const s = i ? -1 : 1, h = v.fighters[i].rig.at('head'), w = v.fighters[i].group.position; const x = w.x + s * h.x, y = h.y + (i ? .02 : .07);
    v.camera.position.set(x + s * 1.35, y + .05, 1.75); v.camera.lookAt(x + s * (i ? .02 : 0), y, h.z); v.camera.fov = i ? 21 : 16.5; v.camera.aspect = 1; v.camera.updateProjectionMatrix(); v.camera.updateMatrixWorld();
    v.stage.group.visible = v.fx.group.visible = false; v.fighters.forEach((f, k) => { f.blade.group.visible = f.blade.trail.visible = false; if (k !== i) f.group.visible = false; else f.group.visible = true; }); v.draw(); }, [i, id]);
  await p.screenshot({ path: `${out}/ui_portrait_${id}.png` });
}
await b.close();
