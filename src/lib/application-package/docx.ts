import { zipSync, strToU8 } from "fflate";
import type { PackageBlock, PackageIntake } from "./contract";
export const DOCX_TEMPLATE_VERSION = "package-ats-1.0";
const xml = (s: string) =>
  s
    // XML 1.0 excludes these controls; keep tab/newline and all printable Unicode.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const paragraph = (text: string, style = "Normal") =>
  `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr><w:r><w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;
const labels = {
  no: {
    summary: "Profil",
    skills: "Kompetanse",
    experience: "Erfaring",
    education: "Utdanning",
    certifications: "Sertifiseringer og tillatelser",
    languages: "Språk",
    earlier: "Tidligere erfaring",
  },
  en: {
    summary: "Profile",
    skills: "Skills",
    experience: "Experience",
    education: "Education",
    certifications: "Certifications and licences",
    languages: "Languages",
    earlier: "Earlier experience",
  },
};
/** Deterministic one-column OOXML. No model-built XML, external links, macros or hidden text. */
export function buildPackageDocx(
  intake: Pick<PackageIntake, "contact" | "linkedin" | "language">,
  blocks: PackageBlock[],
  kind: "cv" | "letter",
): Uint8Array {
  let body = paragraph(intake.contact.name, "Title");
  const contact = [
    intake.contact.email,
    intake.contact.phone,
    intake.contact.location,
    intake.linkedin.choice === "provided" ? intake.linkedin.url : null,
  ]
    .filter(Boolean)
    .join("  |  ");
  if (contact) body += paragraph(contact, "Contact");
  let last = "";
  for (const b of blocks) {
    if (kind === "cv" && b.section !== "headline" && b.section !== "letter" && b.section !== last)
      body += paragraph(
        labels[intake.language][b.section as keyof typeof labels.no] ?? b.section,
        "Heading1",
      );
    for (const line of b.text.split(/\n/).filter((s) => s.trim()))
      body += paragraph(line, b.section === "headline" ? "Subtitle" : "Normal");
    last = b.section;
  }
  if (kind === "letter")
    body +=
      paragraph(intake.language === "no" ? "Med vennlig hilsen" : "Kind regards") +
      paragraph(intake.contact.name);
  body +=
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1021" w:right="1134" w:bottom="1021" w:left="1134"/><w:cols w:num="1"/></w:sectPr>';
  const files: Record<string, string> = {
    "[Content_Types].xml":
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
    "_rels/.rels":
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    "word/_rels/document.xml.rels":
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    "word/document.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${ns}"><w:body>${body}</w:body></w:document>`,
    "word/styles.xml": `<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="${ns}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="22"/><w:lang w:val="${intake.language === "no" ? "nb-NO" : "en-GB"}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="100" w:line="258" w:lineRule="auto"/><w:widowControl/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/><w:color w:val="000000"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Contact"><w:name w:val="Contact"/><w:basedOn w:val="Normal"/><w:rPr><w:sz w:val="18"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="25"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style></w:styles>`,
  };
  return zipSync(
    Object.fromEntries(Object.entries(files).map(([key, value]) => [key, strToU8(value)])),
    { level: 6 },
  );
}
