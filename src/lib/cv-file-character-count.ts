import { unzipSync } from "fflate";
import { characterCount } from "./cover-letter-input";

/** Advisory only. The original file still goes to the existing complete import. */
export async function countCvFileCharacters(file: File): Promise<number | null> {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (file.name.toLowerCase().endsWith(".docx")) {
      const maxXmlBytes = 15 * 1024 * 1024;
      const files = unzipSync(bytes, {
        filter: (entry) => entry.name === "word/document.xml" && entry.originalSize <= maxXmlBytes,
      });
      const xml = files["word/document.xml"];
      if (!xml || xml.length > maxXmlBytes) return null;
      const doc = new DOMParser().parseFromString(new TextDecoder().decode(xml), "application/xml");
      if (doc.getElementsByTagName("parsererror").length) return null;
      const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
      const paragraphs = Array.from(doc.getElementsByTagNameNS(ns, "p"));
      const text = paragraphs
        .map((p) =>
          Array.from(p.getElementsByTagNameNS(ns, "t"))
            .filter((node) => {
              let parent = node.parentElement;
              while (parent && parent !== p) {
                if (parent.namespaceURI === ns && parent.localName === "del") return false;
                parent = parent.parentElement;
              }
              return true;
            })
            .map((node) => node.textContent ?? "")
            .join(""),
        )
        .join("\n")
        .trim();
      return text ? characterCount(text) : null;
    }
    if (!file.name.toLowerCase().endsWith(".pdf")) return null;
    const pdfjs = await import("pdfjs-dist");
    const worker = await import("pdfjs-dist/build/pdf.worker.mjs?url");
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const pdf = await pdfjs.getDocument({ data: bytes }).promise;
    try {
      if (pdf.numPages > 60) return null;
      const pages: string[] = [];
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        pages.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
      }
      const text = pages.join("\n\n").trim();
      return text ? characterCount(text) : null;
    } finally {
      await pdf.loadingTask.destroy();
    }
  } catch {
    // An unreadable/encrypted/scanned file must not be reported as zero characters.
    return null;
  }
}
