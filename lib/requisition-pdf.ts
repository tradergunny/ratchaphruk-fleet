import { readFileSync } from "node:fs";
import path from "node:path";
import { createTranslator } from "next-intl";
import PDFDocument from "pdfkit";
import th from "@/messages/th.json";
import { formatDate, formatTime } from "@/lib/dates";
import { splitPlate } from "@/lib/normalize";
import { SIGNATURE_HEIGHT, SIGNATURE_WIDTH } from "@/lib/signature";
import { formatVisitNumber } from "@/lib/visit-number";

/**
 * The frozen copy of a signed Parts Requisition (issue 19, decision 27): the
 * workshop keeps it in place of a printed, hand-signed form.
 *
 * It is made once, at the moment of signing, from what the requisition says
 * then, and saved with the signature in the same write (lib/handover.ts).
 * After that the database refuses every change to the row, so renaming a
 * part or a person later never touches it. In Thai, with no price: nothing
 * here ever reads one.
 *
 * The fonts are files in this repository (lib/pdf-fonts, OFL), read from
 * disk; next.config.ts makes sure the deployed functions carry them.
 */

export type RequisitionForPdf = {
  workshopName: string;
  branchName: string;
  plate: string | null;
  visitNumber: number | null;
  workTitle: string | null;
  requestedByName: string;
  createdAt: Date;
  lines: { name: string; quantity: number; givenName: string; givenQuantity: number }[];
  handedOverByName: string;
  handedOverAt: Date;
  receivedByName: string;
  signedAt: Date;
  /** SVG path data in the signature's box (lib/signature.ts). */
  signature: string;
};

const FONT_DIR = path.join(process.cwd(), "lib", "pdf-fonts");
let fonts: { regular: Buffer; bold: Buffer } | null = null;
const loadFonts = () =>
  (fonts ??= {
    regular: readFileSync(path.join(FONT_DIR, "IBMPlexSansThai-Regular.woff")),
    bold: readFileSync(path.join(FONT_DIR, "IBMPlexSansThai-SemiBold.woff")),
  });

const INK = "#1a1a1a";
const MUTED = "#6b6b6b";
const RULE = "#d9d9d9";

const spaced = (plate: string) => {
  const { prefix, number } = splitPlate(plate);
  return prefix ? `${prefix} ${number}` : number;
};
const when = (date: Date) => `${formatDate(date, "th", "long")} ${formatTime(date)}`;

/** The PDF's bytes. */
export async function renderRequisitionPdf(r: RequisitionForPdf): Promise<Uint8Array> {
  const t = createTranslator({ locale: "th", messages: th, namespace: "pdf" });
  const { regular, bold } = loadFonts();
  const doc = new PDFDocument({
    size: "A4",
    margin: 56,
    info: { Title: t("title"), Author: r.workshopName, CreationDate: r.signedAt },
  });
  doc.registerFont("regular", regular);
  doc.registerFont("bold", bold);

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<void>((resolve, reject) => {
    doc.on("end", resolve);
    doc.on("error", reject);
  });

  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  /** Start a new page unless `height` more points fit on this one, so nothing is split or clipped. */
  const keepTogether = (height: number) => {
    if (doc.y + height > doc.page.height - doc.page.margins.bottom) doc.addPage();
  };

  // Heading: what this is, and where.
  doc.font("bold").fontSize(22).fillColor(INK).text(t("title"));
  doc.font("regular").fontSize(12).fillColor(MUTED).text(`${r.workshopName} · ${r.branchName}`);
  doc.moveDown(1);

  // What the parts were for, and who asked.
  const facts: [string, string][] = [
    [
      t("for"),
      r.plate
        ? [spaced(r.plate), r.visitNumber != null ? formatVisitNumber(r.visitNumber) : null].filter(Boolean).join(" · ")
        : t("workshopUse"),
    ],
    ...(r.workTitle ? ([[t("work"), r.workTitle]] as [string, string][]) : []),
    [t("askedBy"), `${r.requestedByName} · ${when(r.createdAt)}`],
  ];
  for (const [label, value] of facts) {
    const y = doc.y;
    doc.font("regular").fontSize(11).fillColor(MUTED).text(label, left, y, { width: 110 });
    doc.font("bold").fontSize(12).fillColor(INK).text(value, left + 120, y, { width: width - 120 });
    doc.moveDown(0.3);
  }
  doc.moveDown(0.8);

  // The parts: as asked, and as handed over.
  const col = { n: left, part: left + 28, asked: left + width - 150, given: left + width - 70 };
  const partWidth = col.asked - col.part - 12;
  /** A row's full height: the part handed over, and what was asked for under it if different. */
  const rowHeight = (line: RequisitionForPdf["lines"][number]) => {
    let height = doc.font("bold").fontSize(12).heightOfString(line.givenName, { width: partWidth });
    if (line.givenName !== line.name) {
      height += doc.font("regular").fontSize(10).heightOfString(t("askedAs", { name: line.name }), { width: partWidth });
    }
    return height + doc.currentLineHeight() * 0.5;
  };
  // The headings never sit alone at the foot of a page.
  keepTogether(30 + (r.lines[0] ? rowHeight(r.lines[0]) : 0));
  const head = doc.y;
  doc.font("regular").fontSize(10).fillColor(MUTED);
  doc.text(t("part"), col.part, head);
  doc.text(t("asked"), col.asked, head, { width: 60, align: "right" });
  doc.text(t("given"), col.given, head, { width: 70, align: "right" });
  doc.moveTo(left, doc.y + 4).lineTo(left + width, doc.y + 4).strokeColor(RULE).lineWidth(1).stroke();
  doc.moveDown(0.6);

  r.lines.forEach((line, index) => {
    // A row is never split across pages: its quantities stay beside its part.
    keepTogether(rowHeight(line));
    const y = doc.y;
    const unavailable = line.givenQuantity === 0;
    const swapped = line.givenName !== line.name;
    doc.font("regular").fontSize(11).fillColor(MUTED).text(`${index + 1}.`, col.n, y);
    doc.font("bold").fontSize(12).fillColor(INK).text(line.givenName, col.part, y, { width: partWidth });
    const after = doc.y;
    doc.font("regular").fontSize(12).fillColor(INK).text(String(line.quantity), col.asked, y, { width: 60, align: "right" });
    doc
      .font("bold")
      .fontSize(12)
      .fillColor(INK)
      .text(unavailable ? t("unavailable") : String(line.givenQuantity), col.given, y, { width: 70, align: "right" });
    doc.y = after;
    if (swapped) {
      doc
        .font("regular")
        .fontSize(10)
        .fillColor(MUTED)
        .text(t("askedAs", { name: line.name }), col.part, doc.y, { width: partWidth });
    }
    doc.moveDown(0.5);
  });
  doc.moveTo(left, doc.y).lineTo(left + width, doc.y).strokeColor(RULE).lineWidth(1).stroke();
  doc.moveDown(1.2);

  // Who gave, who received, when, and the signature: one block, kept on one
  // page, so the signature is never drawn past the page's edge.
  const boxWidth = 270;
  const scale = boxWidth / SIGNATURE_WIDTH;
  keepTogether(4 * 20 + 24 + SIGNATURE_HEIGHT * scale + 24);
  doc.font("regular").fontSize(11).fillColor(MUTED).text(t("handedOverBy"), left, doc.y);
  doc.font("bold").fontSize(12).fillColor(INK).text(`${r.handedOverByName} · ${when(r.handedOverAt)}`);
  doc.moveDown(0.6);
  doc.font("regular").fontSize(11).fillColor(MUTED).text(t("receivedBy"));
  doc.font("bold").fontSize(12).fillColor(INK).text(`${r.receivedByName} · ${when(r.signedAt)}`);
  doc.moveDown(0.6);

  const top = doc.y;
  doc.rect(left, top, boxWidth, SIGNATURE_HEIGHT * scale).strokeColor(RULE).lineWidth(1).stroke();
  doc.save();
  doc.translate(left, top).scale(scale);
  doc.path(r.signature).strokeColor(INK).lineWidth(4).lineCap("round").lineJoin("round").stroke();
  doc.restore();
  doc.y = top + SIGNATURE_HEIGHT * scale + 6;
  doc.font("regular").fontSize(10).fillColor(MUTED).text(t("signatureOf", { name: r.receivedByName }), left);

  doc.moveDown(2);
  doc.font("regular").fontSize(9).fillColor(MUTED).text(t("frozen"), left, doc.y, { width });

  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(chunks));
}
