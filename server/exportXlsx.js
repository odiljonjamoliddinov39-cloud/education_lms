import ExcelJS from 'exceljs';

// Shared by every /export route: builds a workbook from one or more
// {name, columns, rows} sheet specs and streams it straight to the
// response as a downloadable .xlsx — columns use ExcelJS's {header, key,
// width} shape, rows are plain objects keyed the same way.
export async function sendXlsx(res, filename, sheets) {
  try {
    const workbook = new ExcelJS.Workbook();
    for (const { name, columns, rows } of sheets) {
      const sheet = workbook.addWorksheet(name);
      sheet.columns = columns;
      sheet.addRows(rows);
      sheet.getRow(1).font = { bold: true };
    }
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    if (res.headersSent) { res.end(); return; }
    res.status(500).json({ error: err.message || 'Could not build the export' });
  }
}
