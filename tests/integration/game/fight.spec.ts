// Plays the shipped single file: a full match through the hook, touch input, and every screen.
import { expect, test, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';

const page_ = pathToFileURL('dist-single/index.html').href;
const open = async (page: Page, q: string): Promise<string[]> => { const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); await page.goto(`${page_}?${q}`); await page.waitForFunction(() => typeof window.game?.step === 'function'); return errors; };
interface State { phase: string; wins: number[]; paused: boolean; round: number; fighters: { x: number; health: number; energy: number; state: string; move: string | null }[] }
const state = (page: Page): Promise<State> => page.evaluate(() => window.game!.state as never);

test('test_boot_opens_title_without_errors @boot', async ({ page }) => {
  const errors = await open(page, 'manual=1&lang=tr'); await page.evaluate(() => window.game!.step(10)); expect(await page.evaluate(() => window.game!.scene)).toBe('title'); await expect(page.locator('h1')).toHaveText('Ay Öfkesi'); expect(errors).toEqual([]);
});
test('test_match_unattended_reaches_result_and_restarts', async ({ page }) => {
  test.setTimeout(90000); const errors = await open(page, 'manual=1&scene=fight&level=hard&seed=5&lang=tr'); for (let i = 0; i < 60 && (await page.evaluate(() => window.game!.scene)) !== 'result'; i++) await page.evaluate(() => window.game!.step(400, false));
  expect(await page.evaluate(() => window.game!.scene)).toBe('result'); expect((await state(page)).wins[1]).toBe(2); await expect(page.locator('.end h2')).toHaveText('Yenilgi');
  await page.locator('[data-do=restart]').click(); await page.evaluate(() => window.game!.step(200)); const s = await state(page); expect(s.round).toBe(1); for (const f of s.fighters) expect(Number.isFinite(f.x)).toBe(true); expect(errors).toEqual([]);
});
test('test_pause_stops_and_resumes_the_fight', async ({ page }) => {
  await open(page, 'manual=1&scene=fight&seed=5'); await page.evaluate(() => window.game!.step(200)); await page.locator('.pause-btn').click(); const a = await state(page); await page.evaluate(() => window.game!.step(60)); expect(await state(page)).toEqual({ ...a, paused: true }); await page.locator('[data-do=resume]').click(); expect((await state(page)).paused).toBe(false);
});
test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 } });
  test('test_touch_upright_phone_moves_and_attacks', async ({ page }) => {
    await open(page, 'manual=1&lang=tr'); await page.locator('[data-do=train]').tap(); await page.evaluate(() => window.game!.step(60)); const x0 = (await state(page)).fighters[0]!.x; const b = (await page.locator('.stick').boundingBox())!, cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const cdp = await page.context().newCDPSession(page); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx, y: cy + 60 }] }); await page.evaluate(() => window.game!.step(20)); expect((await state(page)).fighters[0]!.x).toBeGreaterThan(x0 + .3); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.locator('.pad').tap({ position: { x: 1, y: 1 }, trial: true }); const s = (await page.locator('.act.attack').boundingBox())!; await page.touchscreen.tap(s.x + s.width / 2, s.y + s.height / 2); await page.evaluate(() => window.game!.step(3)); expect((await state(page)).fighters[0]!.move).toBe('light1');
  });
});
