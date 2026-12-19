/**
 * Find a command: in an open project, the command palette (⌘K) searched for a command
 * by a few words of its name and the command run, here hiding the sidebar.
 */
export const title = 'Find a command'

export default async function findCommand(t) {
  const palette = t.role('dialog', 'Command palette')
  const option = palette.getByRole('option', { name: /^Hide sidebar/ })
  const novel = t.role('button', 'Open Novel')

  await t.step('open the app', () => t.open())
  await t.step('see the project picker', () => t.expectVisible(novel))
  if (t.keyboard) {
    await t.step('tab to the first project', async () => {
      await t.press('Tab')
      await t.expectFocused(novel)
    })
    await t.step('open it', () => t.press('Enter'))
  } else {
    await t.step('click the Novel pile', () => t.click(novel))
  }
  await t.step('see the project', () => t.expectVisible(t.role('button', 'Hide sidebar')))
  await t.step('open the command palette', async () => {
    await t.press('Meta+k')
    await t.expectFocused(palette.getByRole('combobox'))
  })
  await t.step('search for the command', async () => {
    await t.type('hide side')
    await t.expectVisible(option)
  })
  if (t.keyboard) await t.step('run the top match with Return', () => t.press('Enter'))
  else await t.step('click the match', () => t.click(option))
  // In a wide window a hidden sidebar peeks out from the edge; its button offers to pin it.
  await t.step('see the palette close and the sidebar hide', async () => {
    await t.expectHidden(palette)
    await t.expectVisible(t.role('button', 'Keep sidebar open'))
  })
}
