import { expect, it } from 'vitest'
import { pageNumbers } from './page-numbers'

it('pageNumbers leaves gaps', () => {
  expect(pageNumbers(1, 3)).toEqual([1, 2, 3])
  expect(pageNumbers(5, 12)).toEqual([1, 'gap', 4, 5, 6, 'gap', 12])
  expect(pageNumbers(1, 0)).toEqual([])
})
