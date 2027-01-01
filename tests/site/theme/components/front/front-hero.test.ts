/** @vitest-environment happy-dom */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { getByRole } from '@testing-library/dom'
import { parse } from 'postcss'
import { afterEach, beforeEach, expect, vi } from 'vitest'
import { h, nextTick, ref } from 'vue'

import { LETTER, SUN } from '../../../../../src/ui/public/symbol.ts'
import { positionOf } from '../../../../../site/.vitepress/lib/front/facts.ts'
import { useFrontMinute } from '../../../../../site/.vitepress/lib/front/minute.ts'
import { useMotion } from '../../../../../site/.vitepress/lib/motion/motion.ts'
import { FrontHero } from '../../../../../site/.vitepress/theme/components/front/front-hero.tsx'
import { data } from '../../../common/data/front.ts'
import { stubMedia } from '../../../common/media.ts'
import { test } from '../../../common/mount.ts'
import { site } from '../../../common/paths.ts'

vi.mock(
  '../../../../../site/.vitepress/lib/front/front.data.ts',
  () => import('../../../common/data/front.ts')
)
vi.mock('vitepress', () => ({
  useData: () => ({ frontmatter: ref({ hero: { name: 'Luxout', tagline: 'How bright it is outside' } }) })
}))

const { day, hero } = data
const floor = day.noon + hero.logs.length - 1
const Home = () =>
  h('div', { class: 'VPHome' }, [h('div', { class: 'VPHero' }, [h(FrontHero)]), h('div', { class: 'band' })])

function scroll(to: number): void {
  vi.stubGlobal('scrollY', to)
  dispatchEvent(new Event('scroll'))
}

beforeEach(() => {
  stubMedia(() => false)
})

afterEach(() => {
  useFrontMinute().value = day.noon
})

test('names the site in the hero’s heading under its drawn title', ({ mount }) => {
  expect(getByRole(mount(Home), 'heading', { level: 1 }).textContent).toBe('Luxout')
})

test('shows each scheme’s title as a block in its own scheme, so it takes the width its art sets', ({
  mount
}) => {
  const arts = [...mount(Home).querySelectorAll('.front-title-art')]

  expect(arts.map(art => [...art.classList].filter(name => name !== 'front-title-art'))).toEqual([
    ['block', 'dark:hidden'],
    ['hidden', 'dark:block']
  ])
})

test('extends the title’s horizon on both sides at the same thickness', ({ mount }) => {
  const word = mount(Home).querySelector<HTMLElement>('.front-word')!

  expect(word.querySelector('.front-line.front-line-left')).not.toBeNull()
  expect(word.querySelector('.front-line.front-line-right')).not.toBeNull()
  expect(hero.shares.line).toBeGreaterThan(0)
  expect(word.style.getPropertyValue('--front-line')).toBe(String(hero.shares.line))
})

test.for(['light', 'dark'] as const)('sets the sun in the %s name’s o', (scheme, { mount }) => {
  const root = mount(Home)
  const name = root.querySelector(`.front-title #${scheme}-name`)!
  const svg = name.closest('svg')!
  const disc = svg.querySelector('.front-setting-sun')!
  const horizon = svg.querySelector(`#${scheme}-sun rect`)!
  const letters = name.querySelectorAll('path')

  expect(letters).toHaveLength(6)
  expect(letters[0]!.getAttribute('d')).toBe(LETTER)
  expect(svg.querySelector(`path[d="${SUN}"]`)?.getAttribute('fill')).toBe(disc.getAttribute('fill'))
  expect(disc.parentElement!.getAttribute('clip-path')).toBe(`url(#${scheme}-sun)`)
  expect(disc.getAttribute('cy')).toBe(horizon.getAttribute('y'))
  expect(Number(disc.getAttribute('r'))).toBeCloseTo(102.31, 2)
  expect(root.querySelector('.front-arc .front-sun')).not.toBeNull()
  expect(root.querySelector(`.front-arc path[d="${LETTER}"]`)).toBeNull()
})

test('paints no box behind the symbol, so the arc runs up to its shape', async () => {
  const sheet = parse(await readFile(join(site, '.vitepress/theme/styles/front.css'), 'utf8'))
  const painted: string[] = []

  sheet.walkRules(/^\.front-arc$/, rule => {
    rule.walkDecls(/^(backdrop-filter|background|box-shadow)/, ({ prop }) => void painted.push(prop))
  })
  expect(painted).toEqual([])
})

test('sets the sun once, with a still half sun under reduced motion', async () => {
  const sheet = parse(await readFile(join(site, '.vitepress/theme/styles/front.css'), 'utf8'))
  const motion: string[] = []

  sheet.walkRules('.front-setting-sun', rule => {
    rule.walkDecls('animation', ({ value }) => {
      expect(rule.parent).toMatchObject({ name: 'media', params: '(prefers-reduced-motion: no-preference)' })
      motion.push(value)
    })
  })
  expect(motion).toEqual(['front-sunset 2.4s cubic-bezier(0.45, 0, 0.2, 1) 0.5s both'])
})

test('colors the sky in each scheme by the reading at noon before any scroll', ({ mount }) => {
  const home = mount(Home).querySelector<HTMLElement>('.VPHome')!
  const step = Math.round(positionOf(day, day.readings[day.noon]!) * 255)

  expect(home.style.getPropertyValue('--front-sky-light')).toBe(hero.schemes.light.skies[step])
  expect(home.style.getPropertyValue('--front-sky-dark')).toBe(hero.schemes.dark.skies[step])
})

test('carries the shared minute from noon to HomeKit’s floor as the page scrolls', async ({ mount }) => {
  mount(Home)

  scroll(1)
  await nextTick()
  expect(useFrontMinute().value).toBeGreaterThan(day.noon)
  expect(useFrontMinute().value).toBeLessThan(floor)

  scroll(1e4)
  await nextTick()
  expect(useFrontMinute().value).toBe(floor)
})

test('holds the minute and the symbol where they stand once the site’s drawings are paused', async ({
  mount
}) => {
  const word = mount(Home).querySelector<HTMLElement>('.front-word')!

  scroll(1e4)
  await nextTick()

  useMotion().set(true)
  await nextTick()
  scroll(0)
  await nextTick()

  expect(useFrontMinute().value).toBe(floor)
  expect(word.style.getPropertyValue('--front-fade')).toBe('0.000')
})

test('shows noon on a page that loads with the site’s drawings paused', async ({ mount }) => {
  localStorage.setItem('luxout-paused', 'true')
  vi.stubGlobal('scrollY', 1e4)

  const word = mount(Home).querySelector<HTMLElement>('.front-word')!

  await nextTick()

  expect(useFrontMinute().value).toBe(day.noon)
  expect(word.style.getPropertyValue('--front-fade')).toBe('1.000')
})

test('sinks the symbol below the horizon once the scroll carries the light past sunset', async ({
  mount
}) => {
  const word = mount(Home).querySelector<HTMLElement>('.front-word')!

  expect(word.style.getPropertyValue('--front-up')).toBe('1')
  expect(word.style.getPropertyValue('--front-y')).toBe('0.0000')

  scroll(1e4)
  await nextTick()

  expect(word.style.getPropertyValue('--front-up')).toBe('0')
  expect(Number(word.style.getPropertyValue('--front-y'))).toBeGreaterThan(1)
})
