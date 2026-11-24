import { launch, newPage, URL, openProject } from './common.mjs'
const b = await launch()
const { page } = await newPage(b)
await page.goto(URL)
await openProject(page)
await page.waitForTimeout(1500)
await page.screenshot({ path: 'p2.png' })
console.log(await page.evaluate(() => [...document.querySelectorAll('.left-sidebar *')].filter(e=>e.textContent.trim()==='Long chapter' && e.children.length===0).map(e => { const inert = e.closest('[inert]'); return `${e.className} inert=${inert ? inert.className : '-'}` })))
await b.close()
