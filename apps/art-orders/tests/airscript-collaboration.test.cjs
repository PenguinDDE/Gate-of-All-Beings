const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const source = fs.readFileSync(path.join(__dirname, "../supabase/airscript/read-collaboration.js"), "utf8");
const read = new Function("Application", source);

function workbook(onRead = rows => rows) {
  const rows = Array.from({ length: 101 }, (_, index) => [index, "fixture"]);
  const ranges = [];
  const sheet = {
    Name: "01_成员名录",
    UsedRange: { Row: 1, Column: 1, Rows: { Count: 101 }, Columns: { Count: 2 } },
    Range(address) {
      ranges.push(address);
      const [, start, end] = /^A(\d+):B(\d+)$/.exec(address);
      return { get Value2() { return onRead(rows.slice(start - 1, Number(end)), ranges.length); } };
    },
  };
  return { rows, ranges, Sheets: { Item: name => name === sheet.Name ? sheet : undefined } };
}

test("reads 100-row batches twice and returns a complete snapshot", () => {
  const book = workbook();
  assert.deepEqual(read(book), {
    version: 1,
    complete: true,
    sheets: [{ sheet_name: "01_成员名录", rows: book.rows }],
  });
  assert.deepEqual(book.ranges, ["A1:B100", "A101:B101", "A1:B100", "A101:B101"]);
});

test("rejects partial data and changes on the second pass", () => {
  assert.throws(() => read(workbook(rows => rows.slice(1))), /不完整/);
  assert.throws(() => read(workbook((rows, call) => call === 4 ? [[100, "changed"]] : rows)), /发生修改/);
});
