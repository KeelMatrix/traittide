/**
 * State-affecting math uses a fixed sequence of IEEE-754 operations so browser
 * and Node runs do not inherit different native transcendental approximations.
 * These helpers target finite engine inputs (absolute angles/coordinates <= 1e6).
 * Reproducible arithmetic supports replay; it is not a cryptographic guarantee.
 */
const PI = Math.PI;
const HALF_PI = PI / 2;
const QUARTER_PI = PI / 4;
const TAU = PI * 2;
const TAN_PI_OVER_EIGHT = 0.41421356237309503;

// Split 2π retains the small remainder when subtracting many complete turns.
// Within the supported range, turns * TAU_HIGH is exactly representable.
const TAU_HIGH = 6.28318530693650245668;
const TAU_LOW = 2.43084020260247689973e-10;

const SINE_COEFFICIENTS = [
  1, -1 / 6, 1 / 120, -1 / 5040, 1 / 362880,
  -1 / 39916800, 1 / 6227020800, -1 / 1307674368000,
  1 / 355687428096000, -1 / 121645100408832000,
] as const;

const ATAN_COEFFICIENTS = [
  1, -1 / 3, 1 / 5, -1 / 7, 1 / 9, -1 / 11,
  1 / 13, -1 / 15, 1 / 17, -1 / 19, 1 / 21, -1 / 23,
  1 / 25, -1 / 27, 1 / 29, -1 / 31, 1 / 33, -1 / 35,
  1 / 37, -1 / 39, 1 / 41, -1 / 43, 1 / 45, -1 / 47,
] as const;

function reduceAngle(angle: number): number {
  const turns = Math.round(angle / TAU);
  return (angle - turns * TAU_HIGH) - turns * TAU_LOW;
}

export function hypot(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}

export function sin(angle: number): number {
  if (angle === 0) return angle; // Preserve negative zero.
  let reduced = reduceAngle(angle);
  if (reduced > HALF_PI) reduced = PI - reduced;
  else if (reduced < -HALF_PI) reduced = -PI - reduced;
  const square = reduced * reduced;
  let polynomial: number = SINE_COEFFICIENTS[SINE_COEFFICIENTS.length - 1];
  for (let i = SINE_COEFFICIENTS.length - 2; i >= 0; i--) polynomial = SINE_COEFFICIENTS[i] + square * polynomial;
  return reduced * polynomial;
}

export function cos(angle: number): number {
  // Reduce before adding π/2 so large angles do not lose the phase shift.
  return sin(reduceAngle(angle) + HALF_PI);
}

/** atan(value) for 0 <= value <= 1, reduced to |reduced| <= tan(π/8). */
function atanUnit(value: number): number {
  const shifted = value > TAN_PI_OVER_EIGHT;
  const reduced = shifted ? (value - 1) / (value + 1) : value;
  const square = reduced * reduced;
  let polynomial: number = ATAN_COEFFICIENTS[ATAN_COEFFICIENTS.length - 1];
  for (let i = ATAN_COEFFICIENTS.length - 2; i >= 0; i--) polynomial = ATAN_COEFFICIENTS[i] + square * polynomial;
  return (shifted ? QUARTER_PI : 0) + reduced * polynomial;
}

export function atan2(y: number, x: number): number {
  if (y === 0) {
    if (x < 0 || Object.is(x, -0)) return Object.is(y, -0) ? -PI : PI;
    return y;
  }
  if (x === 0) return y < 0 ? -HALF_PI : HALF_PI;
  const absX = Math.abs(x), absY = Math.abs(y);
  let angle = absY > absX ? HALF_PI - atanUnit(absX / absY) : atanUnit(absY / absX);
  if (x < 0) angle = PI - angle;
  return y < 0 ? -angle : angle;
}
