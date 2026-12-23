import { describe, expect, it } from 'vitest'
import en from './locales/en.json'
import zh from './locales/zh.json'

type Tree = { [key: string]: string | Tree }

function flatten(tree: Tree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([k, v]) => (typeof v === 'string' ? [[prefix + k, v]] : flatten(v, `${prefix}${k}.`)))
}

/*
 * Convention: a key ending in `title` is a heading, one ending in `description` is the subheading
 * under it. Neither ends with a full stop: it reads wrong in both languages, worst in Chinese.
 */
// Plural forms (`_one`, `_other`) are the same key.
const isHeading = (key: string) => /(title|description)(_(zero|one|two|few|many|other))?$/i.test(key)

describe.each([
  ['en', en],
  ['zh', zh],
])('%s locale', (_lang, locale) => {
  it('headings and subheadings have no trailing full stop', () => {
    const offenders = flatten(locale as Tree)
      .filter(([k, v]) => isHeading(k) && /[.。]$/.test(v))
      .map(([k]) => k)
    expect(offenders).toEqual([])
  })

  it('single sentences have no trailing full stop', () => {
    const offenders = flatten(locale as Tree)
      // affixRule lists allowed characters: its dot is one of them. Several sentences keep their stops.
      .filter(([k, v]) => !k.endsWith('.affixRule') && /[.。]$/.test(v) && !/[.?!]\s|[。？！]./.test(v.replace(/e\.g\. /g, '')))
      .map(([k]) => k)
    expect(offenders).toEqual([])
  })

  it('has every English key', () => {
    // Plural forms differ by language (English _one/_other, Chinese _other only).
    const base = (k: string) => k.replace(/_(zero|one|two|few|many|other)$/, '')
    const keys = new Set(flatten(locale as Tree).map(([k]) => base(k)))
    expect(flatten(en as Tree).filter(([k]) => !keys.has(base(k))).map(([k]) => k)).toEqual([])
  })
})

// The font stack starts with Chinese fonts, which draw curly quotes full-width: "what’ s".
it('English uses straight quotes and apostrophes', () => {
  expect(flatten(en as Tree).filter(([, v]) => /[‘’“”]/.test(v)).map(([k]) => k)).toEqual([])
})
