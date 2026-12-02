import { characterCount, COVER_LETTER_INPUT_LIMIT } from "@/lib/cover-letter-input";
const number = (n: number) => n.toLocaleString("nb-NO");
/** Advisory at import: storage/import is complete; the later letter input is capped. */
export function AdInputLengthNotice({ text }: { text: string }) {
  const count = characterCount(text);
  const over = count > COVER_LETTER_INPUT_LIMIT;
  return (
    <div
      className={
        over
          ? "mt-2 rounded-md border border-amber-500/50 p-3 text-sm"
          : "mt-1 text-xs text-muted-foreground"
      }
    >
      <p>
        {number(count)} tegn · grense i søknadsbrev: {number(COVER_LETTER_INPUT_LIMIT)}
      </p>
      {over && (
        <p className="mt-1" role="status" aria-live="polite">
          Teksten er lengre enn grunnlaget søknadsbrevgeneratoren kan bruke. Forkort gjerne teksten
          før import. Du kan også beholde hele annonsen; før et brev lages må du bekrefte eventuell
          avkorting. Ingen tekst slettes fra den lagrede annonsen.
        </p>
      )}
    </div>
  );
}
