/**
 * Start a project: from the project picker, a new project named and created, and the
 * writer in it. By keyboard the picker is one tab stop whose arrows move between the
 * piles; End reaches the "New project" pile, which is always last.
 */
export const title = 'Start a project'

export default async function startProject(t) {
  const newProject = t.role('button', 'New project')
  const dialog = t.role('dialog', 'New project')
  const name = dialog.getByRole('textbox', { name: 'Project name' })

  await t.step('open the app', () => t.open())
  // The list shows skeletons before the piles load, with nothing to tab to: wait for the piles.
  await t.step('see the project picker', async () => {
    await t.expectVisible(t.role('list', 'Projects'))
    await t.expectVisible(newProject)
  })
  if (t.keyboard) {
    await t.step('tab into the projects', () => t.press('Tab'))
    await t.step('move to the New project pile', async () => {
      await t.press('End')
      await t.expectFocused(newProject)
    })
    await t.step('open it', () => t.press('Enter'))
  } else {
    await t.step('click the New project pile', () => t.click(newProject))
  }
  await t.step('see the New project sheet, its name field focused', async () => {
    await t.expectVisible(dialog)
    await t.expectFocused(name)
  })
  await t.step('name the project', () => t.type('Harbour lights'))
  if (t.keyboard) await t.step('create it with Return', () => t.press('Enter'))
  else await t.step('click Create', () => t.click(dialog.getByRole('button', { name: 'Create', exact: true })))
  await t.step('land in the new, empty project', async () => {
    await t.expectVisible(t.page.getByRole('complementary').getByText('Harbour lights', { exact: true }))
    await t.expectVisible(t.role('button', 'Create new document'))
  })
}
