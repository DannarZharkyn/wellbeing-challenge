import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import {
  activityReportCells,
  participationRate,
  reportCount,
  reportDateRange,
  reportMetrics,
  reportNotes,
  type ParticipationReport,
} from './participation-report';

const dark = '#182427';
const green = '#274F40';
const red = '#A81922';
const muted = '#495654';
const margin = 44;
const width = 524;

export function downloadParticipationReport(report: ParticipationReport) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter', compress: true });
  doc.setProperties({ title: `${report.name} | Participation report` });

  function text(value: string, x: number, y: number, size: number, color = dark, bold = false) {
    doc
      .setFont('helvetica', bold ? 'bold' : 'normal')
      .setTextColor(color)
      .setFontSize(size);
    doc.text(value, x, y);
  }

  function heading(title: string, y: number) {
    doc.setFont('times').setTextColor(dark).setFontSize(28);
    const lines = doc.splitTextToSize(title, width) as string[];
    doc.text(lines, margin, y);
    return y + (lines.length - 1) * 32;
  }

  function section(title: string, y: number) {
    doc.setFont('times').setTextColor(dark).setFontSize(18);
    doc.text(title, margin, y);
  }

  const format = reportCount.format;
  const team = report.type === 'group';
  const entries = report.leaderboard;
  const tableOptions = {
    margin: { top: 88, right: margin, bottom: 58, left: margin },
    headStyles: { fillColor: green, textColor: '#FFFFFF' },
    alternateRowStyles: { fillColor: '#F7F5EF' },
    styles: { fontSize: 10, cellPadding: 7, textColor: dark, overflow: 'linebreak' as const },
    rowPageBreak: 'avoid' as const,
  };

  text('COMPETITION REPORT', margin, 100, 10, red, true);
  let y = heading(report.name, 136);
  text(`${team ? 'Group' : 'Individual'} competition | Ended`, margin, y + 22, 11, green, true);
  text(reportDateRange(report), margin, y + 39, 10, muted);
  section('Participation overview', y + 73);

  const metricsTop = y + 85;
  reportMetrics(report).forEach(({ label, value }, index) => {
    const x = margin + index * 133;
    doc.setFillColor(label === 'Participated' ? '#EAF2ED' : '#F7F5EF');
    doc.roundedRect(x, metricsTop, 125, 60, 5, 5, 'F');
    text(format(value), x + 10, metricsTop + 28, 23, dark, true);
    text(label, x + 10, metricsTop + 47, 10, muted, true);
  });
  text(
    `${participationRate(report)}% of registered students completed at least one activity.`,
    margin,
    metricsTop + 81,
    10,
    green,
    true,
  );
  y = metricsTop + 100;
  for (const note of reportNotes) {
    doc.setFont('helvetica').setFontSize(9);
    const lines = doc.splitTextToSize(note, width) as string[];
    for (const line of lines) {
      text(line, margin, y, 9, muted);
      y += 12;
    }
  }
  section('Assigned activities', y + 23);
  autoTable(doc, {
    ...tableOptions,
    startY: y + 35,
    head: [['Activity', 'Type', 'Timer', 'Journaling', 'Completions']],
    body: report.activities.length
      ? report.activities.map(activityReportCells)
      : [[{ content: 'No activities were assigned.', colSpan: 5 }]],
    columnStyles: { 4: { halign: 'right' } },
  });

  doc.addPage();
  text('FINAL RESULTS', margin, 100, 10, red, true);
  y = heading(team ? 'Team leaderboard' : 'Individual leaderboard', 136);
  doc.setFont('helvetica').setFontSize(10);
  const nameLines = doc.splitTextToSize(report.name, width) as string[];
  for (const line of nameLines) {
    y += 15;
    text(line, margin, y, 10, muted);
  }
  if (entries[0]) {
    doc.setFont('times').setFontSize(18);
    const winnerLines = doc.splitTextToSize(entries[0].name, width - 38) as string[];
    const cardHeight = 58 + Math.max(0, winnerLines.length - 1) * 21;
    doc.setFillColor('#EAF2ED').roundedRect(margin, y + 20, width, cardHeight, 6, 6, 'F');
    text(
      `FIRST PLACE   |   ${format(entries[0].points)} POINTS`,
      margin + 14,
      y + 39,
      9,
      green,
      true,
    );
    doc.setFont('times').setTextColor(green).setFontSize(18);
    doc.text(winnerLines, margin + 14, y + 63);
    y += cardHeight + 20;
  }
  autoTable(doc, {
    ...tableOptions,
    startY: y + 20,
    head: [['Rank', team ? 'Team' : 'Participant', 'Completions', 'Points']],
    body: entries.length
      ? entries.map((row) => [row.rank, row.name, format(row.completions), format(row.points)])
      : [[{ content: 'No points were recorded.', colSpan: 4 }]],
    columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' } },
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFillColor(red).rect(0, 0, 612, 6, 'F');
    text('BOSTON UNIVERSITY', margin, 42, 10, red, true);
    text('Wellbeing Challenge', margin, 58, 10, dark, true);
    doc.setDrawColor('#E5E5DC').line(margin, 73, 568, 73);
    doc.line(margin, 744, 568, 744);
    text('WELLBEING CHALLENGE  /  PARTICIPATION REPORT', margin, 761, 8, muted, true);
    doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(muted);
    doc.text(`${page} / ${pages}`, 568, 761, { align: 'right' });
  }
  const slug = report.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`${slug || 'wellbeing-challenge'}-participation-report.pdf`);
}
