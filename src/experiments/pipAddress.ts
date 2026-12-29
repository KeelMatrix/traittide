/** Clover Hollow's planting map reads left to right, starting at A1. */
export const columns = 16;
const rows = 10;

export function address(cell: number): string {
  if (!Number.isInteger(cell) || cell < 0 || cell >= rows * columns) throw new Error('Cell outside Clover Hollow.');
  return String.fromCharCode(65 + cell % columns) + (Math.floor(cell / columns) + 1);
}

export function parseAddress(site: string): number {
  const label = site.trim().toUpperCase();
  if (!/^[A-P]([1-9]|10)$/.test(label)) throw new Error('Choose a site from A1 to P10.');
  return (Number(label.slice(1)) - 1) * columns + label.charCodeAt(0) - 65;
}
