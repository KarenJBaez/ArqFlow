import PDFDocument from 'pdfkit';
import { money, reportDate } from '../public/report-format.js';
export function projectReport(res, project, tasks, expenses) {
  const pdf = new PDFDocument({
    size: 'A4',
    margin: 48,
    info: { Title: 'ArqFlow | Informe de obra', Author: 'ArqFlow' },
  });
  res.writeHead(200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'attachment; filename="arqflow-informe-' + project.id + '.pdf"',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  pdf.pipe(res);
  const heading = (t) => {
    if (pdf.y > 690) pdf.addPage();
    pdf.moveDown(0.65).fillColor('#315f4c').font('Helvetica-Bold').fontSize(15).text(t);
    pdf.moveDown(0.4).font('Helvetica').fontSize(10).fillColor('#23312b');
  };
  const line = (t) => {
    pdf.fontSize(10).text(t, { lineGap: 3 });
  };
  pdf.fillColor('#315f4c').font('Helvetica-Bold').fontSize(23).text('ArqFlow');
  pdf.fontSize(11).font('Helvetica').text('INFORME DE OBRA');
  pdf.moveDown(1);
  pdf.font('Helvetica-Bold').fillColor('#23312b').fontSize(24).text(project.name);
  pdf
    .font('Helvetica')
    .fontSize(10)
    .text(
      'Generado: ' +
        new Date().toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' }),
    );
  heading('Datos del proyecto');
  line('Cliente: ' + project.client);
  line('Ubicación: ' + project.location);
  line('Tipo: ' + project.type + ' | Estado: ' + project.status);
  line('Fecha de entrega: ' + reportDate(project.due));
  heading('Resumen de avance y presupuesto');
  line(
    'Tareas completadas: ' +
      project.completed_tasks +
      ' de ' +
      project.task_count +
      ' (' +
      project.progress +
      '%)',
  );
  line('Presupuesto previsto: ' + money(project.budget));
  line('Gastos registrados: ' + money(project.spent));
  line('Saldo: ' + money(project.budget - project.spent));
  pdf
    .moveDown(0.4)
    .fontSize(9)
    .fillColor('#68756d')
    .text('El porcentaje corresponde a tareas completadas, no a avance físico certificado.');
  heading('Tareas');
  if (!tasks.length) line('Sin tareas registradas.');
  for (const t of tasks) {
    if (pdf.y > 710) pdf.addPage();
    line(t.title + ' | ' + t.stage + ' | Prioridad ' + t.priority + ' | ' + reportDate(t.due));
  }
  heading('Gastos');
  if (!expenses.length) line('Sin gastos registrados.');
  for (const e of expenses) {
    if (pdf.y > 710) pdf.addPage();
    line(reportDate(e.date) + ' | ' + e.category + ' | ' + e.description + ' | ' + money(e.amount));
  }
  pdf
    .moveDown(1)
    .fontSize(9)
    .fillColor('#68756d')
    .text(
      'Informe generado a partir de los registros del usuario. No constituye certificación de obra ni presupuesto contractual.',
    );
  pdf.end();
}
