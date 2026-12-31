// Module 7 Style: Streams using Transform (with transform() and optional flush())
// Owners:
// - Diviti Bharadwaj: CSV question import parser
// - Kadiyala Sama Kruthika: CSV result export formatter

const { Transform } = require("stream");

const parseCsvLine = (line) => {
  const fields = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const ch = line[index];

    if (inQuotes) {
      if (ch === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      if (current.length > 0) {
        throw new Error("Unexpected quote inside unquoted CSV field.");
      }
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }

  if (inQuotes) {
    throw new Error("Unterminated quoted CSV field.");
  }

  fields.push(current);
  return fields;
};

const createCsvParserStream = () => {
  let buffer = "";
  let headers = null;
  let rowNumber = 0;
  let isFirstChunk = true;

  const handleRecord = (recordText, streamInstance) => {
    if (recordText.trim() === "") {
      return;
    }

    if (!headers) {
      headers = parseCsvLine(recordText).map((item) => item.trim());
      streamInstance.csvHeaders = headers;
      return;
    }

    rowNumber += 1;
    try {
      const values = parseCsvLine(recordText);
      const data = {};
      for (let i = 0; i < headers.length; i += 1) {
        data[headers[i]] = values[i] !== undefined ? values[i].trim() : "";
      }

      streamInstance.push({
        rowNumber,
        headers,
        extraColumns: values.length - headers.length,
        data,
        parseError: null,
      });
    } catch (error) {
      streamInstance.push({
        rowNumber,
        headers,
        extraColumns: 0,
        data: null,
        parseError: error.message,
      });
    }
  };

  const extractRecords = (isFinal, streamInstance) => {
    let start = 0;
    let inQuotes = false;

    for (let i = 0; i < buffer.length; i += 1) {
      const ch = buffer[i];
      if (ch === '"') {
        if (inQuotes && buffer[i + 1] === '"') {
          i += 1;
          continue;
        }
        inQuotes = !inQuotes;
      } else if (!inQuotes && (ch === "\n" || ch === "\r")) {
        const line = buffer.slice(start, i);
        if (ch === "\r" && buffer[i + 1] === "\n") {
          i += 1;
        }
        start = i + 1;
        handleRecord(line, streamInstance);
      }
    }

    buffer = buffer.slice(start);
    if (isFinal && buffer.length > 0) {
      const lastLine = buffer;
      buffer = "";
      handleRecord(lastLine, streamInstance);
    }
  };

  const parserStream = new Transform({
    readableObjectMode: true,
    transform(chunk, encoding, callback) {
      try {
        let text = chunk.toString("utf8");
        if (isFirstChunk) {
          if (text.charCodeAt(0) === 0xfeff) {
            text = text.slice(1);
          }
          isFirstChunk = false;
        }
        buffer += text;
        extractRecords(false, this);
        callback();
      } catch (error) {
        callback(error);
      }
    },
    flush(callback) {
      try {
        extractRecords(true, this);
        callback();
      } catch (error) {
        callback(error);
      }
    },
  });

  parserStream.csvHeaders = null;
  return parserStream;
};

const escapeCsvCell = (value) => {
  if (value === null || value === undefined) {
    return "";
  }
  let text = String(value);

  // Protect spreadsheet users from formula injection
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }

  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
};

const createCsvFormatterStream = (columns) => {
  let headerSent = false;

  return new Transform({
    writableObjectMode: true,
    transform(row, encoding, callback) {
      try {
        if (!headerSent) {
          const headerLine = `${columns.map((col) => escapeCsvCell(col.label)).join(",")}\r\n`;
          this.push(headerLine);
          headerSent = true;
        }
        const rowLine = `${columns.map((col) => escapeCsvCell(row[col.key])).join(",")}\r\n`;
        this.push(rowLine);
        callback();
      } catch (error) {
        callback(error);
      }
    },
    flush(callback) {
      if (!headerSent) {
        const headerLine = `${columns.map((col) => escapeCsvCell(col.label)).join(",")}\r\n`;
        this.push(headerLine);
      }
      callback();
    },
  });
};

module.exports = {
  parseCsvLine,
  escapeCsvCell,
  createCsvParserStream,
  createCsvFormatterStream,
};
