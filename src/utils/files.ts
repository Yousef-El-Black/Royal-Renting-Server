import path from "path";
import { Response } from "express";
import PDFDocument from "pdfkit";
import writeExcelFile from "write-excel-file/node";
import { exportText, ExportText } from "../config/exportTexts";
import { Language } from "./locale";

const MIME_TYPES = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};

export const sendFile = (
  res: Response,
  name: string,
  type: keyof typeof MIME_TYPES,
  file: Buffer,
) => {
  res.set({
    "Content-Type": MIME_TYPES[type],
    "Content-Disposition": `attachment; filename="${name}.${type}"`,
    // Lets the dashboard read the file name from another address.
    "Access-Control-Expose-Headers": "Content-Disposition",
    "Cache-Control": "no-store",
  });
  res.send(file);
};

export type ExcelColumn<T> = {
  title: ExportText;
  width?: number;
  value: (row: T) => string | number | null | undefined;
};

export const toExcel = <T>(
  sheet: ExportText,
  rows: T[],
  columns: ExcelColumn<T>[],
  language: Language,
): Promise<Buffer> =>
  writeExcelFile(
    [
      columns.map(({ title }) => ({
        value: exportText(title, language),
        fontWeight: "bold" as const,
      })),
      ...rows.map((row) =>
        columns.map(({ value }) => {
          const cell = value(row);
          if (cell === null || cell === undefined || cell === "") return null;
          return typeof cell === "number"
            ? { value: cell, type: Number, format: "#,##0" }
            : // Always text, so a name that starts with "=" is never a formula.
              { value: cell, type: String };
        }),
      ),
    ],
    {
      sheet: exportText(sheet, language),
      columns: columns.map(({ width = 18 }) => ({ width })),
      stickyRowsCount: 1,
      rightToLeft: language === "ar",
    },
  ).toBuffer();

const FONTS = path.join(__dirname, "../../assets/fonts");
const MARGIN = 48;
const INK = "#0a0a0a";
const MUTED = "#5c584f";
const LINE = "#e5e3dc";
const ARABIC = /[\u0621-\u065F\u066E-\u06D3]/;
// Arabic words together, other words together, and the spaces between them.
const AR = "\\u0621-\\u065F\\u066E-\\u06D3";
const RUNS = new RegExp(
  `[${AR}]+(?:[\\s،]+[${AR}]+)*|[^\\s${AR}]+(?:\\s+[^\\s${AR}]+)*|\\s+`,
  "g",
);
const MIRRORED: Record<string, string> = { "(": ")", ")": "(" };

export type PdfColumn = { title: string; share: number; number?: boolean };

// A small layout for our reports. Arabic pages are mirrored.
export class PdfPage {
  private doc = new PDFDocument({ size: "A4", margin: MARGIN });
  private chunks: Buffer[] = [];
  private y = MARGIN;
  private width = this.doc.page.width - MARGIN * 2;

  constructor(private language: Language) {
    this.doc.registerFont("regular", `${FONTS}/IBMPlexSansArabic-Regular.ttf`);
    this.doc.registerFont("bold", `${FONTS}/IBMPlexSansArabic-SemiBold.ttf`);
    this.doc.on("data", (chunk: Buffer) => this.chunks.push(chunk));
  }

  private get rtl() {
    return this.language === "ar";
  }

  // pdfkit writes one direction at a time, so text that mixes Arabic with
  // English or numbers is drawn piece by piece.
  private pieces(text: string) {
    const list = (text.match(RUNS) ?? []).map((run) => {
      // A bracket on its own belongs to the Arabic word next to it.
      const part = (this.rtl && MIRRORED[run]) || run;
      const features = ARABIC.test(part)
        ? { features: ["rtla" as const] }
        : {};
      return { part, features, width: this.doc.widthOfString(part, features) };
    });
    return this.rtl ? list.reverse() : list;
  }

  // Shortens long text, so it never runs into the next column.
  private fit(text: string, width: number) {
    const measure = (value: string) =>
      this.pieces(value).reduce((sum, piece) => sum + piece.width, 0);
    if (measure(text) <= width) return text;
    let short = text;
    while (short.length > 1 && measure(`${short}..`) > width) {
      short = short.slice(0, -1);
    }
    return `${short.trimEnd()}..`;
  }

  // "start" is the left edge in English and the right edge in Arabic.
  private write(
    text: string,
    start: number,
    width: number,
    {
      size = 10,
      font = "regular",
      color = INK,
      atEnd = false,
    }: { size?: number; font?: string; color?: string; atEnd?: boolean } = {},
  ) {
    this.doc.font(font).fontSize(size).fillColor(color);
    const pieces = this.pieces(this.fit(text, width));
    const total = pieces.reduce((sum, piece) => sum + piece.width, 0);
    const left = this.rtl
      ? this.doc.page.width - MARGIN - start - width
      : MARGIN + start;
    let x = left + (this.rtl !== atEnd ? width - total : 0);
    pieces.forEach(({ part, features, width: partWidth }) => {
      this.doc.text(part, x, this.y, { lineBreak: false, ...features });
      x += partWidth;
    });
  }

  private room(height: number) {
    if (this.y + height <= this.doc.page.height - MARGIN) return false;
    this.doc.addPage();
    this.y = MARGIN;
    return true;
  }

  private line() {
    this.doc
      .moveTo(MARGIN, this.y)
      .lineTo(MARGIN + this.width, this.y)
      .lineWidth(0.7)
      .strokeColor(LINE)
      .stroke();
  }

  title(text: string, subtitle: string) {
    this.write("Royal Rent", 0, this.width, { font: "bold", color: MUTED });
    this.y += 20;
    this.write(text, 0, this.width, { size: 20, font: "bold" });
    this.y += 32;
    this.write(subtitle, 0, this.width, { color: MUTED });
    this.y += 28;
    return this;
  }

  heading(text: string) {
    this.room(90);
    this.y += 14;
    this.write(text, 0, this.width, { size: 13, font: "bold" });
    this.y += 26;
    return this;
  }

  // Label and value pairs, two in each row.
  facts(items: [string, string][]) {
    const half = this.width / 2;
    for (let index = 0; index < items.length; index += 2) {
      this.room(46);
      const top = this.y;
      items.slice(index, index + 2).forEach(([label, value], column) => {
        this.y = top;
        this.write(label, column * half, half - 16, { size: 9, color: MUTED });
        this.y = top + 15;
        this.write(value, column * half, half - 16, { size: 14, font: "bold" });
      });
      this.y = top + 46;
    }
    return this;
  }

  table(columns: PdfColumn[], rows: string[][]) {
    const total = columns.reduce((sum, { share }) => sum + share, 0);
    const row = (cells: string[], style: { font?: string; color?: string }) => {
      let start = 0;
      columns.forEach(({ share, number }, index) => {
        const width = (share / total) * this.width;
        this.write(cells[index] ?? "", start, width - 10, {
          size: 9,
          atEnd: number,
          ...style,
        });
        start += width;
      });
      this.y += 18;
      this.line();
      this.y += 6;
    };
    const titles = columns.map(({ title }) => title);
    const header = () => {
      if (titles.some(Boolean)) row(titles, { font: "bold", color: MUTED });
    };
    this.room(60);
    header();
    rows.forEach((cells) => {
      if (this.room(26)) header();
      row(cells, {});
    });
    return this;
  }

  finish() {
    return new Promise<Buffer>((resolve, reject) => {
      this.doc
        .on("end", () => resolve(Buffer.concat(this.chunks)))
        .on("error", reject);
      this.doc.end();
    });
  }
}
