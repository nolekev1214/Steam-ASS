const fs = require("fs");
const { parse } = require("csv-parse/sync");

const REQUIRED_COLUMNS = ["steamID", "username", "gameID", "achievementName"];

function loadMembers(filePath) {
  const content = fs.readFileSync(filePath, "utf8");
  const header = parse(content, { to_line: 1, bom: true, trim: true })[0] || [];
  const missingColumns = REQUIRED_COLUMNS.filter((column) => !header.includes(column));
  if (missingColumns.length > 0) {
    throw new Error(
      `Missing required column(s) in ${filePath}: ${missingColumns.join(", ")}`
    );
  }

  const records = parse(content, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    trim: true,
  });

  records.forEach((record, index) => {
    const emptyFields = REQUIRED_COLUMNS.filter((column) => !record[column]);
    if (emptyFields.length > 0) {
      throw new Error(
        `Empty required field(s) in ${filePath} row ${index + 2}: ${emptyFields.join(", ")}`
      );
    }
  });

  return records.map((record) => {
    const member = {};
    for (const column of REQUIRED_COLUMNS) {
      member[column] = record[column];
    }
    return member;
  });
}

module.exports = { loadMembers };
