import { launch, newPage, URL, openProject, openDoc } from './common.mjs'
const b = await launch()
const { page } = await newPage(b)
await page.goto(URL); await openProject(page); await openDoc(page, 'Chapter one')
await page.locator('.ProseMirror p').nth(2).click()
await page.waitForTimeout(5000)
console.log(await page.evaluate(() => document.getAnimations().map(a => `${a.constructor.name} ${a.animationName || a.id || ''} on ${a.effect?.target?.tagName}.${String(a.effect?.target?.className).slice(0,60)} iter=${a.effect?.getTiming().iterations} state=${a.playState}`)))
await b.close()
