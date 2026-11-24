import fs from 'node:fs'
import { launch, newPage, URL, openProject, openDoc } from './common.mjs'
const b = await launch()
const { page, cdp } = await newPage(b, { throttle: 4 })
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start')
await page.goto(URL)
await page.locator('text=Novel >> visible=true').first().waitFor()
await page.waitForTimeout(1500)
fs.writeFileSync('prof-load-4.json', JSON.stringify((await cdp.send('Profiler.stop')).profile))
await openProject(page); await page.waitForTimeout(1500)
await cdp.send('Profiler.start')
await openDoc(page, 'Long chapter'); await page.waitForTimeout(3000)
fs.writeFileSync('prof-longopen-4.json', JSON.stringify((await cdp.send('Profiler.stop')).profile))
await b.close()
