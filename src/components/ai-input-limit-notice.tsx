import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { characterCount, COVER_LETTER_INPUT_LIMIT, type InputLengthWarning } from "@/lib/cover-letter-input";

const number = (n: number) => n.toLocaleString("nb-NO");

/** Advisory at import: storage/import is complete; the later letter input is capped. */
export function AdInputLengthNotice({ text }: { text: string }) {
  const count = characterCount(text);
  const over = count > COVER_LETTER_INPUT_LIMIT;
  return (
    <div className={over ? "mt-2 rounded-md border border-amber-500/50 p-3 text-sm" : "mt-1 text-xs text-muted-foreground"}>
      <p>{number(count)} tegn · grense i søknadsbrev: {number(COVER_LETTER_INPUT_LIMIT)}</p>
      {over && <p className="mt-1" role="status" aria-live="polite">Teksten er lengre enn grunnlaget søknadsbrevgeneratoren kan bruke. Forkort gjerne teksten før import. Du kan også beholde hele annonsen; før et brev lages må du bekrefte eventuell avkorting. Ingen tekst slettes fra den lagrede annonsen.</p>}
    </div>
  );
}

type Confirmation = { title: string; description: string; details: string[]; proceed: string };

/** Resolve on cancel, navigation and abort as well as on the explicit action. */
export function useInputLimitConfirmation() {
  const [pending, setPending] = useState<Confirmation | null>(null);
  const settle = useRef<((value: boolean) => void) | null>(null);
  const finish = useCallback((value: boolean) => {
    settle.current?.(value);
    settle.current = null;
    setPending(null);
  }, []);
  useEffect(() => () => { settle.current?.(false); settle.current = null; }, []);

  const confirm = useCallback((question: Confirmation, signal?: AbortSignal) => {
    settle.current?.(false);
    if (signal?.aborted) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      const onAbort = () => finish(false);
      settle.current = (value) => {
        signal?.removeEventListener("abort", onAbort);
        resolve(value);
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      setPending(question);
    });
  }, [finish]);

  const confirmLetter = useCallback((warnings: InputLengthWarning[], signal?: AbortSignal) => confirm({
    title: "Grunnlaget er over 10 000 tegn",
    description: "Gå tilbake og forkort annonseteksten eller profilen, eller velg å bruke de første 10 000 tegnene av hvert grunnlag. Avkorting kan utelate relevant informasjon. Originalene beholdes.",
    details: warnings.map((w) => `${w.field === "ad_text" ? "Annonsetekst" : "Profilgrunnlag"}: ${number(w.characters)} tegn. ${number(w.omitted)} tegn vil ikke bli brukt.`),
    proceed: "Fortsett med avkortet grunnlag",
  }, signal), [confirm]);

  const dialog = (
    <AlertDialog open={pending !== null} onOpenChange={(open) => { if (!open) finish(false); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{pending?.title}</AlertDialogTitle>
          <AlertDialogDescription>{pending?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="list-disc space-y-1 pl-5 text-sm">{pending?.details.map((detail) => <li key={detail}>{detail}</li>)}</ul>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => finish(false)}>Tilbake og forkort</AlertDialogCancel>
          <AlertDialogAction onClick={() => finish(true)}>{pending?.proceed}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { confirm, confirmLetter, dialog };
}
