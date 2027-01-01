/** @vitest-environment happy-dom */
import { fireEvent, getAllByRole, getByRole } from '@testing-library/dom'
import { expect, vi } from 'vitest'
import { nextTick } from 'vue'

import { LogoWipe } from '../../../../../site/.vitepress/theme/components/identity/logo.tsx'
import { data } from '../../../common/data/identity.ts'
import { keyOn, test } from '../../../common/mount.ts'

vi.mock(
  '../../../../../site/.vitepress/lib/identity/identity.data.ts',
  () => import('../../../common/data/identity.ts')
)

test('draws the title and the mark at 16, 32, and 48 pixels on each ground', ({ mount }) => {
  const host = mount(LogoWipe)

  expect(getAllByRole(host, 'img').map(img => img.getAttribute('alt'))).toEqual([
    'The lettered L and half sun on Cararra',
    'luxout, the title on Cararra',
    'The mark at 16 pixels',
    'The mark at 32 pixels',
    'The mark at 48 pixels',
    'The lettered L and half sun on Near Black',
    'luxout, the title on Near Black',
    'The mark at 16 pixels',
    'The mark at 32 pixels',
    'The mark at 48 pixels'
  ])
})

test('lays the construction and its key over the symbol on the switch', async ({ mount }) => {
  const host = mount(LogoWipe)
  const toggle = getByRole(host, 'button')
  const key = host.querySelector('ul')!.parentElement!

  expect(key.inert).toBe(true)

  fireEvent.click(toggle)
  await nextTick()

  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  expect(key.inert).toBe(false)
  expect(host.querySelectorAll('svg.opacity-100')).toHaveLength(2)
})

test.for([
  { inset: '0 0% 0 0', key: 'End' },
  { inset: '0 100% 0 0', key: 'Home' }
])('wipes Near Black to inset($inset) on $key', async ({ inset, key }, { mount }) => {
  const host = mount(LogoWipe)

  await keyOn(getByRole(host, 'slider'), key)
  await nextTick()

  expect(host.querySelector<HTMLElement>('[style*="clip-path"]')!.style.clipPath).toBe(`inset(${inset})`)
})

test('draws each ground’s own form of the title and the mark', ({ mount }) => {
  const { svgs } = data.logo
  const drawn = getAllByRole(mount(LogoWipe), 'img').map(img =>
    decodeURIComponent(img.getAttribute('src')!.replace('data:image/svg+xml,', ''))
  )

  expect(drawn).toEqual(
    (['light', 'dark'] as const).flatMap(scheme => [
      svgs.mark[scheme],
      svgs.title[scheme],
      ...Array(3).fill(svgs.mark[scheme])
    ])
  )
})

test('extends the sun’s base and traces the three rays from its center', ({ mount }) => {
  const host = mount(LogoWipe)
  const overlay = host.querySelector('.relative > svg')!
  const group = overlay.querySelector('g')!

  expect(group.getAttribute('transform')).toBe('scale(.5) translate(-3.5 0)')
  expect(group.querySelector('path')!.getAttribute('d')).toBe('M0 48.5H64')
  expect(group.querySelector('circle')!.getAttribute('r')).toBe('11')
  expect(group.querySelector('g')!.getAttribute('transform')).toBe('translate(41 48.5)')
  expect(
    [...group.querySelectorAll('g[transform^="translate"] path')].map(ray => ray.getAttribute('transform'))
  ).toEqual(['rotate(0)', 'rotate(30)', 'rotate(60)'])
  expect(host.textContent).toContain('Sun 11-unit radius (one unit is 1/64 of the drawing’s width)')
  expect(host.textContent).toContain('Needle 30° from vertical')
})
