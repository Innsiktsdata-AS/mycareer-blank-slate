import { describe, expect, it } from "vitest";
import { csvCell } from "@/lib/csv";

describe("csvCell", () => {
  it("nøytraliserer verdier som regneark ville tolket som formel", () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvCell("+47 123")).toBe("'+47 123");
    expect(csvCell("-1+1")).toBe("'-1+1");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("  =1+1")).toBe("'  =1+1");
    expect(csvCell("\t=1+1")).toBe("'\t=1+1");
  });

  it("lar vanlig tekst og ekte tall stå urørt", () => {
    expect(csvCell("Kari")).toBe("Kari");
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell(null)).toBe("");
    expect(csvCell(["a", "b"])).toBe("a | b");
  });

  it("setter anførselstegn rundt skilletegn", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell("a;b")).toBe('"a;b"');
    expect(csvCell('si "hei"')).toBe('"si ""hei"""');
  });
});
