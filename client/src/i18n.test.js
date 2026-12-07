import { describe, expect, test } from 'vitest'
import { translate } from './i18n.js'

describe('translate', () => {
  test('I1: Korean looks the English text up and fills the numbers in', () => {
    expect(translate('ko', 'Tier {n}', { n: 3 })).toBe('3단')
  })

  test('I2: English keeps the text as written and still fills the numbers in', () => {
    expect(translate('en', 'Tier {n}', { n: 3 })).toBe('Tier 3')
  })

  test('I3: a text with no Korean entry stays in English', () => {
    expect(translate('ko', 'Not in the table')).toBe('Not in the table')
  })
})
