const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function neutralizeCsvCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = FORMULA_PREFIX.test(str) ? `'${str}` : str;

  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function toCsv(headers, rows) {
  const lines = [headers.map((h) => neutralizeCsvCell(h)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => neutralizeCsvCell(cell)).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}
