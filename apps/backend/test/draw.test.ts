import { describe, expect, it } from 'vitest'
import { drawAssignments } from '../src/domain/draw.js'

describe('drawAssignments', () => {
  it.each([[], ['a']].map((ids) => ({ ids })))(
    'rejects groups smaller than two: $ids',
    ({ ids }) => {
      expect(() => drawAssignments(ids)).toThrow('At least two')
    },
  )

  it('rejects duplicate IDs', () => {
    expect(() => drawAssignments(['a', 'b', 'a'])).toThrow('unique')
  })

  it('rejects a fixed-point permutation before accepting a draw', () => {
    const indices = [1, 0]
    expect(drawAssignments(['a', 'b'], () => indices.shift()!)).toEqual([
      { giverId: 'a', recipientId: 'b' },
      { giverId: 'b', recipientId: 'a' },
    ])
    expect(indices).toHaveLength(0)
  })

  it('accepts multiple cycles', () => {
    const indices = [2, 2, 0]
    expect(
      drawAssignments(['a', 'b', 'c', 'd'], () => indices.shift()!).map(
        ({ recipientId }) => recipientId,
      ),
    ).toEqual(['b', 'a', 'd', 'c'])
  })

  it.each([2, 3, 10, 100])(
    'returns a derangement in repeated draws of %i participants',
    (size) => {
      const ids = Array.from({ length: size }, (_, index) => String(index))
      for (let attempt = 0; attempt < 30; attempt++) {
        const pairs = drawAssignments(ids)
        expect(pairs.map(({ giverId }) => giverId)).toEqual(ids)
        expect(new Set(pairs.map(({ recipientId }) => recipientId))).toEqual(
          new Set(ids),
        )
        expect(
          pairs.every(({ giverId, recipientId }) => giverId !== recipientId),
        ).toBe(true)
      }
    },
  )
})
