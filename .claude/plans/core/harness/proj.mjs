import { launch, newPage, URL, pct, r } from './common.mjs'
const b = await launch()
for (const throttle of [1, 4]) {
  const d = []
  for (let i = 0; i < 20; i++) {
    const { ctx, page } = await newPage(b, { throttle })
    await page.addInitScript(() => { addEventListener('pointerdown', () => { window.__first ??= performance.now() }, true) })
    await page.goto(URL)
    await page.locator('text=Novel >> visible=true').first().dblclick()
    await page.locator('.left-sidebar .file-item-label >> visible=true').first().waitFor()
    d.push(await page.evaluate(() => performance.now() - window.__first))
    await ctx.close()
  }
  console.log(`project open throttle=${throttle} p50=${r(pct(d, 50))} p95=${r(pct(d, 95))}`)
}
await b.close()
