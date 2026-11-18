import { describe, expect, it } from 'vitest';
import { atan2, cos, hypot, sin } from '../engine/math';

describe('deterministic simulation math', () => {
  it('matches native trigonometry across dense turns and range-reduction boundaries', () => {
    const angles: number[] = [];
    for (let i = -10000; i <= 10000; i++) angles.push(i * Math.PI / 317);
    for (let i = -1000; i <= 1000; i++) angles.push(i * 1000);
    for (const turn of [-150000, -100, -1, 0, 1, 100, 150000]) {
      for (const quadrant of [-2, -1, 0, 1, 2]) {
        for (const offset of [-1e-10, 0, 1e-10]) angles.push(turn * 2 * Math.PI + quadrant * Math.PI / 2 + offset);
      }
    }
    let sineError = 0, cosineError = 0;
    for (const angle of angles) {
      sineError = Math.max(sineError, Math.abs(sin(angle) - Math.sin(angle)));
      cosineError = Math.max(cosineError, Math.abs(cos(angle) - Math.cos(angle)));
    }
    expect(sineError).toBeLessThan(1e-14);
    expect(cosineError).toBeLessThan(1e-14);
    expect(Object.is(sin(-0), -0)).toBe(true);
    expect(cos(0)).toBeCloseTo(1, 14);
  });

  it('matches native atan2 in every quadrant and around both reduction boundaries', () => {
    const vectors: [number, number][] = [];
    for (let x = -50; x <= 50; x++) for (let y = -50; y <= 50; y++) vectors.push([y / 7, x / 7]);
    for (const ratio of [1e-12, 0.41421356237309503 - 1e-12, 0.41421356237309503, 0.41421356237309503 + 1e-12, 1 - 1e-12, 1]) {
      for (const scale of [1e-9, 1, 150, 10000, 1e6]) {
        for (const signX of [-1, 1]) for (const signY of [-1, 1]) {
          vectors.push([signY * ratio * scale, signX * scale], [signY * scale, signX * ratio * scale]);
        }
      }
    }
    let error = 0;
    for (const [y, x] of vectors) error = Math.max(error, Math.abs(atan2(y, x) - Math.atan2(y, x)));
    expect(error).toBeLessThan(1e-14);
  });

  it('preserves atan2 axes, quadrants, and signed-zero conventions exactly', () => {
    for (const y of [-1, -0, 0, 1]) {
      for (const x of [-1, -0, 0, 1]) expect(atan2(y, x)).toBe(Math.atan2(y, x));
    }
  });

  it('computes vector lengths accurately throughout the engine coordinate range', () => {
    expect(hypot(3, 4)).toBe(5);
    expect(hypot(-0, -0)).toBe(0);
    const coordinates = [-1e6, -10000, -400, -150, -1, -1e-9, 0, 1e-9, 1, 150, 400, 10000, 1e6];
    let relativeError = 0;
    for (const x of coordinates) for (const y of coordinates) {
      const expected = Math.hypot(x, y);
      relativeError = Math.max(relativeError, Math.abs(hypot(x, y) - expected) / (expected || 1));
    }
    expect(relativeError).toBeLessThan(1e-14);
  });

  it('returns identical values independently of call order or previous inputs', () => {
    const inputs = [-1e6, -Math.PI, -0, 0, 0.41421356237309503, Math.PI / 2, 97.123, 1e6];
    const evaluate = (value: number) => [sin(value), cos(value), atan2(value, 123), hypot(value, 123)];
    const expected = inputs.map(evaluate);
    for (let repetition = 0; repetition < 10; repetition++) {
      [...inputs].reverse().forEach(evaluate);
      expect(inputs.map(evaluate)).toEqual(expected);
    }
  });
});
