import test from 'node:test';
import assert from 'node:assert/strict';
import { money, reportDate, expenseCsv } from '../public/report-format.js';

test('report values preserve centavos and format dates for Argentina', () => {
  assert.match(money(2500.5), /2\.500,50/);
  assert.match(money(2500), /2\.500$/);
  assert.equal(reportDate('2027-03-15'), '15/03/2027');
});
test('CSV preserves decimal commas, quotes, BOM, filter and protects formula cells', () => {
  const list = [
    {
      project_id: 1,
      description: '  =SUM(1;2)',
      category: 'Materiales',
      date: '2026-12-18',
      amount: 1250.75,
    },
    {
      project_id: 1,
      description: 'Hormigón "H25"; bolsas',
      category: 'Materiales',
      date: '2026-12-18',
      amount: 12.5,
    },
    {
      project_id: 2,
      description: 'Otro proyecto',
      category: 'Otros',
      date: '2026-12-18',
      amount: 99,
    },
  ];
  const csv = expenseCsv(list, (id) => 'Obra ' + id, '1');
  assert.ok(csv.startsWith('\ufeff'));
  assert.ok(csv.includes('"\'  =SUM(1;2)"'));
  assert.ok(csv.includes('"Hormigón ""H25""; bolsas"'));
  assert.ok(csv.includes('"18/12/2026";"1250,75"'));
  assert.ok(csv.includes('"12,50"'));
  assert.ok(!csv.includes('Otro proyecto'));
});
