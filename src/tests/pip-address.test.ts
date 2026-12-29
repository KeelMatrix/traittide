import { expect, it } from 'vitest';
import { address, parseAddress } from '../experiments/pipAddress';

it('uses the same one-based labels for replay and the planting map', () => {
  expect(address(0)).toBe('A1');
  expect(address(83)).toBe('D6');
  expect(parseAddress(' d6 ')).toBe(83);
  expect(address(159)).toBe('P10');
  for (let cell = 0; cell < 160; cell++) expect(parseAddress(address(cell))).toBe(cell);
});

it('rejects malformed and out-of-bounds planting sites', () => {
  for (const site of ['', 'D', 'D0', 'A11', 'Q1', 'AA1', 'D06', '83', 'D6.5', 'D6x']) {
    expect(() => parseAddress(site)).toThrow();
  }
  for (const cell of [-1, 160, NaN, 2.5]) expect(() => address(cell)).toThrow();
});
