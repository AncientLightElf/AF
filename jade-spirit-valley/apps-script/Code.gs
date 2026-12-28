/**
 * Mengirim seluruh sheet JOB sebagai CSV. Hanya baca.
 * @OnlyCurrentDoc
 */
const SHEET = 'JOB';

function doGet() {
  const sheet = SpreadsheetApp.getActive().getSheetByName(SHEET);
  if (!sheet) return ContentService.createTextOutput(`Sheet ${SHEET} tidak ada di file ini.`);
  const rows = sheet.getDataRange().getDisplayValues().filter((row) => row.some(Boolean));
  return ContentService.createTextOutput(rows.map((row) => row.map(quote).join(',')).join('\n')).setMimeType(ContentService.MimeType.CSV);
}

function quote(value) {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}
