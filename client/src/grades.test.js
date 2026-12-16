import { describe, expect, test } from 'vitest'
import { crestGrade, gearGrade } from './grades.js'

describe('grades', () => {
  test('gear changes colour at +5, +10, +15 and +20', () => {
    const at = (level) => gearGrade(level)

    expect([at(0), at(4)]).toEqual([undefined, undefined])
    expect([at(5), at(9)]).toEqual(['grade-green', 'grade-green'])
    expect([at(10), at(14)]).toEqual(['grade-blue', 'grade-blue'])
    expect([at(15), at(19)]).toEqual(['grade-purple', 'grade-purple'])
    expect(at(20)).toBe('grade-orange')
  })

  test('each of the five crests has its own grade and nothing else does', () => {
    const names = ['Seed Crest', 'Sprout Crest', 'Harvest Crest', 'Heirloom Crest', 'Prize Crest']

    expect(names.map(crestGrade)).toEqual(['crest-seed', 'crest-sprout', 'crest-harvest', 'crest-heirloom', 'crest-prize'])
    expect(crestGrade('Wheat')).toBeUndefined()
  })
})
