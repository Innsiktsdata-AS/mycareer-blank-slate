import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { type InputLengthWarning } from "@/lib/cover-letter-input";

const number = (n: number) => n.toLocaleString("nb-NO");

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
  useEffect(
    () => () => {
      settle.current?.(false);
      settle.current = null;
    },
    [],
  );

  const confirm = useCallback(
    (question: Confirmation, signal?: AbortSignal) => {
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
    },
    [finish],
  );

  const confirmLetter = useCallback(
    (warnings: InputLengthWarning[], signal?: AbortSignal) =>
      confirm(
        {
          title: "Grunnlaget er over 10 000 tegn",
          description:
            "Gå tilbake og forkort annonseteksten eller profilen, eller velg å bruke de første 10 000 tegnene av hvert grunnlag. Avkorting kan utelate relevant informasjon. Originalene beholdes.",
          details: warnings.map(
            (w) =>
              `${w.field === "ad_text" ? "Annonsetekst" : "Profilgrunnlag"}: ${number(w.characters)} tegn. ${number(w.omitted)} tegn vil ikke bli brukt.`,
          ),
          proceed: "Fortsett med avkortet grunnlag",
        },
        signal,
      ),
    [confirm],
  );

  const dialog = (
    <AlertDialog
      open={pending !== null}
      onOpenChange={(open) => {
        if (!open) finish(false);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{pending?.title}</AlertDialogTitle>
          <AlertDialogDescription>{pending?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {pending?.details.map((detail) => (
            <li key={detail}>{detail}</li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => finish(false)}>Tilbake og forkort</AlertDialogCancel>
          <AlertDialogAction onClick={() => finish(true)}>{pending?.proceed}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { confirm, confirmLetter, dialog };
}
