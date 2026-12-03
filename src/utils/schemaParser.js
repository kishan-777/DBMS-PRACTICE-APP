/**
 * Parse SQL setup scripts or Normalization sample records into clean
 * structured table data so the UI renders crisp HTML tables like TestPad.
 */

function splitTopLevelCommas(str) {
  const parts = [];
  let cur = '';
  let depth = 0;
  let inQuote = false;
  let quoteChar = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (inQuote) {
      cur += ch;
      if (ch === quoteChar && str[i - 1] !== '\\') inQuote = false;
    } else if (ch === "'" || ch === '"') {
      inQuote = true;
      quoteChar = ch;
      cur += ch;
    } else if (ch === '(') {
      depth++;
      cur += ch;
    } else if (ch === ')') {
      depth--;
      cur += ch;
    } else if (ch === ',' && depth === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function cleanVal(token) {
  const t = token.trim();
  if ((t.startsWith("'") && t.endsWith("'")) || (t.startsWith('"') && t.endsWith('"'))) {
    return t.slice(1, -1);
  }
  return t;
}

function parseTupleRows(valuesStr) {
  const rows = [];
  let i = 0;
  while (i < valuesStr.length) {
    if (valuesStr[i] === '(') {
      let depth = 1;
      let inQuote = false;
      let quoteChar = '';
      let j = i + 1;
      while (j < valuesStr.length && depth > 0) {
        const ch = valuesStr[j];
        if (inQuote) {
          if (ch === quoteChar && valuesStr[j - 1] !== '\\') inQuote = false;
        } else if (ch === "'" || ch === '"') {
          inQuote = true;
          quoteChar = ch;
        } else if (ch === '(') {
          depth++;
        } else if (ch === ')') {
          depth--;
        }
        j++;
      }
      const inner = valuesStr.slice(i + 1, j - 1);
      rows.push(splitTopLevelCommas(inner).map(cleanVal));
      i = j;
    } else {
      i++;
    }
  }
  return rows;
}

const NORM_COLUMNS = {
  Patient_Visits: [
    { name: 'patient_id', type: 'VARCHAR(10)', constraints: 'Unique identifier for each patient' },
    { name: 'patient_name', type: 'VARCHAR(50)', constraints: 'Full name of the patient' },
    { name: 'doctor_id', type: 'VARCHAR(10)', constraints: 'Unique identifier for each doctor' },
    { name: 'doctor_name', type: 'VARCHAR(50)', constraints: 'Name of the attending doctor' },
    { name: 'specialization', type: 'VARCHAR(50)', constraints: 'Medical specialization of the doctor' },
    { name: 'visit_date', type: 'DATE', constraints: "Date of the patient's visit" },
    { name: 'diagnosis', type: 'VARCHAR(100)', constraints: 'Diagnosis made during the visit' },
    { name: 'ward_id', type: 'VARCHAR(10)', constraints: 'Identifier for the hospital ward' },
    { name: 'ward_name', type: 'VARCHAR(50)', constraints: 'Name of the hospital ward' },
  ],
  Project_Assignments: [
    { name: 'emp_id', type: 'VARCHAR(10)', constraints: 'Unique identifier for each employee' },
    { name: 'emp_name', type: 'VARCHAR(50)', constraints: 'Full name of the employee' },
    { name: 'project_id', type: 'VARCHAR(10)', constraints: 'Unique identifier for each project' },
    { name: 'project_name', type: 'VARCHAR(50)', constraints: 'Name of the project' },
    { name: 'hours_worked', type: 'INT', constraints: 'Number of hours worked on the project' },
    { name: 'manager_name', type: 'VARCHAR(50)', constraints: 'Name of the project manager' },
    { name: 'dept_id', type: 'VARCHAR(10)', constraints: "Identifier for the employee's department" },
    { name: 'dept_name', type: 'VARCHAR(50)', constraints: 'Name of the department' },
    { name: 'manager_phone', type: 'BIGINT', constraints: 'Contact phone number of the project manager' },
  ],
};

export function parseQuestionTables(question) {
  const tables = [];
  const setup = (question.setup_sql || '').trim();

  if (setup) {
    const createRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?(\w+)`?\s*\(([\s\S]*?)\)\s*;/gi;
    let m;
    while ((m = createRe.exec(setup)) !== null) {
      const name = m[1];
      const defs = splitTopLevelCommas(m[2]);
      const columns = [];
      for (const def of defs) {
        if (/^(PRIMARY|FOREIGN|UNIQUE|KEY|INDEX|CONSTRAINT|CHECK)\b/i.test(def)) continue;
        const parts = def.trim().split(/\s+/);
        const colName = parts[0].replace(/`/g, '');
        const colType = parts[1] || '';
        const extra = parts.slice(2).join(' ');
        columns.push({ name: colName, type: colType, constraints: extra });
      }
      tables.push({ name, columns, rows: [] });
    }

    const insertRe = /INSERT\s+INTO\s+`?(\w+)`?(?:\s*\([^)]*\))?\s+VALUES\s*([\s\S]*?)\s*;/gi;
    while ((m = insertRe.exec(setup)) !== null) {
      const name = m[1];
      const rows = parseTupleRows(m[2]);
      const tbl = tables.find((t) => t.name.toLowerCase() === name.toLowerCase());
      if (tbl) tbl.rows.push(...rows);
    }
    return tables;
  }

  // Normalization questions (no setup_sql, sample records in schema_display)
  const disp = question.schema_display || '';
  const normMatch = disp.match(/Sample Records\s*\((\w+)\):\s*([\s\S]*)/i);
  if (normMatch) {
    const name = normMatch[1];
    const definedCols = NORM_COLUMNS[name] || [];
    const rows = parseTupleRows(normMatch[2]);
    if (rows.length > 0) {
      const cols = definedCols.length === rows[0].length
        ? definedCols
        : rows[0].map((_, idx) => ({ name: `col_${idx + 1}`, type: '', constraints: '' }));
      tables.push({
        name,
        columns: cols,
        rows,
        hasDescriptions: definedCols.length === rows[0].length,
      });
    }
  }

  return tables;
}
