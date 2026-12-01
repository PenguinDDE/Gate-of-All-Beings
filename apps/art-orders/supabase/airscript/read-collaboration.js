// AirScript 2.0. Install in each workbook and choose its allowlist below.
// Keep the invocation private. Returned snapshots may contain personal data.
const sheetNames = ["01_成员名录"];
// For the organization workbook use:
// const sheetNames = ["01_组织架构", "02_职责边界", "03_任务对接链", "05_存量任务清点"];

function bounds(sheet) {
  const used = sheet.UsedRange;
  const rows = used.Row + used.Rows.Count - 1;
  const columns = used.Column + used.Columns.Count - 1;
  if (!Number.isInteger(rows) || !Number.isInteger(columns) ||
      rows < 1 || rows > 20000 || columns < 1 || columns > 64 ||
      rows * columns > 100000) {
    throw new Error("工作表范围异常，停止读取");
  }
  return { rows, columns };
}

function columnName(index) {
  let name = "";
  while (index > 0) {
    index--;
    name = String.fromCharCode(65 + index % 26) + name;
    index = Math.floor(index / 26);
  }
  return name;
}

function readSheet(sheet, extent) {
  const rows = [];
  const lastColumn = columnName(extent.columns);
  for (let start = 1; start <= extent.rows; start += 100) {
    const end = Math.min(extent.rows, start + 99);
    const batch = sheet.Range("A" + start + ":" + lastColumn + end).Value2;
    if (!Array.isArray(batch) || batch.length !== end - start + 1 ||
        batch.some(row => !Array.isArray(row) || row.length !== extent.columns)) {
      throw new Error("分批读取不完整");
    }
    rows.push(...batch);
  }
  return rows;
}

const snapshots = sheetNames.map(name => {
  const sheet = Application.Sheets.Item(name);
  if (!sheet || sheet.Name !== name) throw new Error("缺少所需工作表");
  const extent = bounds(sheet);
  const rows = readSheet(sheet, extent);
  if (!rows.some(row => row.some(value => value != null && String(value).trim()))) {
    throw new Error("工作表为空，停止读取");
  }
  return { sheet, extent, rows };
});

for (const { sheet, extent, rows } of snapshots) {
  if (JSON.stringify(bounds(sheet)) !== JSON.stringify(extent) ||
      JSON.stringify(readSheet(sheet, extent)) !== JSON.stringify(rows) ||
      JSON.stringify(bounds(sheet)) !== JSON.stringify(extent)) {
    throw new Error("工作表在读取期间发生修改，请重试");
  }
}

return {
  version: 1,
  complete: true,
  sheets: snapshots.map(({ sheet, rows }) => ({ sheet_name: sheet.Name, rows })),
};
