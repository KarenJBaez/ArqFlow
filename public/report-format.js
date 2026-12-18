// Shared presentation rules for dashboard and downloadable reports.
export function money(value) {
  const digits = Number.isInteger(value) ? 0 : 2;
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    minimumFractionDigits: digits,
    maximumFractionDigits: 2,
  }).format(value);
}
export function reportDate(value) {
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? match[3] + '/' + match[2] + '/' + match[1] : String(value);
}
// Quote every cell, escape embedded quotes, and prevent spreadsheet formula execution.
function csvCell(value) {
  const text = String(value);
  const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}
export function expenseCsv(expenses, projectName, filter = '') {
  const rows = [
    ['Concepto', 'Proyecto', 'Categoría', 'Fecha', 'Importe ARS'],
    ...expenses
      .filter((x) => !filter || String(x.project_id) === String(filter))
      .map((x) => [
        x.description,
        projectName(x.project_id),
        x.category,
        reportDate(x.date),
        Number(x.amount).toFixed(2).replace('.', ','),
      ]),
  ];
  return '\ufeff' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n') + '\r\n';
}
