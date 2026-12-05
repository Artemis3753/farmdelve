import { describe, expect, it } from 'vitest'
import { applyPresence } from './usePresence.js'

const ann = { id: 1, name: 'ann', x: 3, y: 4, facing: 'down', walking: false }
const bob = { id: 2, name: 'bob', x: 8, y: 5, facing: 'left', walking: false }

describe('applyPresence', () => {
  it('replaces the whole list on welcome', () => {
    const players = [{ id: 2, name: 'bob', x: 8, y: 5, facing: 'left' }]
    expect(applyPresence([ann], { type: 'welcome', players })).toEqual([bob])
  })

  it('adds a player once even if the join arrives twice', () => {
    const joined = { type: 'joined', player: { id: 2, name: 'bob', x: 8, y: 5, facing: 'left' } }
    expect(applyPresence(applyPresence([ann], joined), joined)).toEqual([ann, bob])
  })

  it('walks only when the position changes', () => {
    const step = { type: 'moved', id: 1, x: 4, y: 4, facing: 'right' }
    const [walked] = applyPresence([ann], step)
    expect(walked).toEqual({ ...ann, x: 4, facing: 'right', walking: true })

    const turn = { type: 'moved', id: 1, x: 3, y: 4, facing: 'up' }
    expect(applyPresence([ann], turn)[0].walking).toBe(false)

    expect(applyPresence([walked], { type: 'stopped', id: 1 })[0].walking).toBe(false)
  })

  it('removes the player who left', () => {
    expect(applyPresence([ann, bob], { type: 'left', id: 1 })).toEqual([bob])
  })
})
