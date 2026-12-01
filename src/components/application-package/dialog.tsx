// src/components/application-package/dialog.tsx
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  packageCommandSchema,
  type ApplicationPackageView,
  type DialogInput,
  type DialogItem,
  type PackageCommand,
  type PackageFactChange,
  type PackageQuestion,
} from "@/lib/application-package/contract";
import {
  FACT_CATEGORIES,
  atomTypeForCategory,
  factCategory,
  type FactCategoryId,
} from "@/lib/application-package/fact-categories";
import {
  dialogSaveSourceVersion,
  sameDialogInput as sameInput,
} from "@/lib/application-package/dialog-drafts";
import { dialogReadiness } from "@/lib/application-package/dialog-readiness";
import { suggestedDocumentLanguage } from "@/lib/application-package/document-language";

/* ------------------------------------------------------------------ */
/* Typer og hjelpere                                                   */
/* ------------------------------------------------------------------ */

type Props = {
  state: ApplicationPackageView;
  busy: boolean;
  onCommand: (command: PackageCommand) => Promise<void>;
};

type Disposition = DialogInput["disposition"];
type Target = DialogInput["target"];
type Intent = DialogInput["intent"];
type FactChangeView = ApplicationPackageView["factChanges"][number];
type Fact = ApplicationPackageView["facts"][number];
type Coverage = NonNullable<ApplicationPackageView["matching"]>["coverage"][number];

type View =
  | { kind: "overview" }
  | { kind: "card"; key: string }
  | { kind: "questions"; index: number }
  | { kind: "finish" };

type SaveState = "saving" | "error" | "unconfirmed";

type CardMeta = { target: Target; targetId: string };

const MAX_KEY = 80;
const AUTOSAVE_MS = 1200;

const safeKey = (prefix: string, raw: string) =>
  (prefix + raw.replace(/[^a-zA-Z0-9_-]/g, "")).slice(0, MAX_KEY);
const questionKey = (q: PackageQuestion) => safeKey("q_", q.key);
const requirementKey = (reqId: string) => safeKey("r_", reqId);
const highlightKey = (factId: string) => safeKey("h_", factId.replace(/-/g, ""));
const freeKey = () => `free_${Date.now()}`;

const NEEDS_TEXT: Disposition[] = ["answered", "estimate"];
const NEEDS_AI: Disposition[] = ["answered", "estimate", "cannot_quantify"];

const DISPOSITION_LABEL: Record<Disposition, string> = {
  answered: "Svar",
  estimate: "Anslag (merkes som anslag)",
  cannot_quantify: "Kan ikke tallfeste",
  unsure: "Usikker",
  no_experience: "Har ikke erfaring med dette",
  skipped: "Hopp over",
};

const INTENT_LABEL: Record<Intent, { title: string; help: string }> = {
  wording: {
    title: "Beskriv det annerledes",
    help: "Endrer bare hvordan det beskrives i denne søknaden.",
  },
  correct: {
    title: "Rett en feil i profilen",
    help: "Velg opplysningen som er feil. Den erstattes først når du godkjenner endringen.",
  },
  add: {
    title: "Legg til ny opplysning",
    help: "Nye opplysninger blir forslag som du godkjenner før de brukes.",
  },
};

const COVERAGE_LABEL: Record<Coverage["status"], string> = {
  strong: "Sterkt treff",
  partial: "Delvis – foreløpig",
  unresolved: "Uavklart",
  eligibility_unconfirmed: "Påkrevd – ikke bekreftet ennå",
  confirmed_unmet: "Mangler (bekreftet av deg)",
};

const IMPORTANCE_LABEL = { must: "Må-krav", important: "Viktig", nice: "Fint å ha" } as const;

function dispositionsFor(target: Target, question: PackageQuestion | null): Disposition[] {
  if (target === "highlight") return ["answered"];
  if (target === "free") return ["answered", "estimate"];
  if (target === "requirement") return ["answered", "unsure", "no_experience"];
  const kind = question?.kind;
  const base: Disposition[] = ["answered"];
  if (kind === "result") base.push("cannot_quantify", "estimate");
  if (kind === "unregistered_experience" || kind === "qualification" || kind === "result")
    base.push("no_experience");
  base.push("unsure");
  if (!question?.required) base.push("skipped");
  return base;
}

function inputOf(item: DialogItem): DialogInput {
  return {
    key: item.key,
    target: item.target,
    targetId: item.targetId,
    intent: item.intent,
    replacesFactId: item.replacesFactId,
    text: item.text,
    disposition: item.disposition,
  };
}

function stripStatus(change: FactChangeView): PackageFactChange {
  const {
    status: _status,
    atomId: _atomId,
    ...rest
  } = change as FactChangeView & { atomId?: string };
  return rest;
}

function hasDocumentation(fact: Fact | undefined) {
  if (!fact) return false;
  const d = fact.documentation.trim().toLowerCase();
  return d === "documented";
}

function formatPeriod(f: PackageFactChange) {
  if (!f.eventStart) return null;
  const cut = (s: string) =>
    f.eventPrecision === "year" ? s.slice(0, 4) : f.eventPrecision === "month" ? s.slice(0, 7) : s;
  return f.eventEnd ? `${cut(f.eventStart)} – ${cut(f.eventEnd)}` : cut(f.eventStart);
}

/* ------------------------------------------------------------------ */
/* Hovedkomponent                                                      */
/* ------------------------------------------------------------------ */

export function ApplicationPackageDialog({ state, busy, onCommand }: Props) {
  const stateRef = useRef(state);
  stateRef.current = state;

  const running = state.status === "running";
  const locked = busy || running;
  const items = useMemo(() => state.dialog?.items ?? [], [state.dialog?.items]);
  const storedByKey = useMemo(() => new Map(items.map((i) => [i.key, i])), [items]);
  const factById = useMemo(() => new Map(state.facts.map((f) => [f.id, f])), [state.facts]);
  const changeByKey = useMemo(
    () => new Map(state.factChanges.map((c) => [c.key, c])),
    [state.factChanges],
  );
  const coverageByReq = useMemo(
    () => new Map((state.matching?.coverage ?? []).map((c) => [c.requirementId, c])),
    [state.matching],
  );

  const [view, setView] = useState<View>(() => {
    const active = state.dialog?.activeKey;
    if (active) {
      const qi = state.questions.findIndex((q) => questionKey(q) === active);
      return qi >= 0 ? { kind: "questions", index: qi } : { kind: "card", key: active };
    }
    return { kind: "overview" };
  });

  // Lokale utkast styres av brukerens nøkkel, ikke av state.version
  const [drafts, setDrafts] = useState<Record<string, DialogInput>>({});
  const [metaByKey, setMetaByKey] = useState<Record<string, CardMeta>>({});
  const [saveState, setSaveState] = useState<Record<string, SaveState>>({});
  const [commandError, setCommandError] = useState<string | null>(null);
  const lastSentRef = useRef<Record<string, DialogInput>>({});
  const baseVersionsRef = useRef<Record<string, number>>({});
  const inFlightRef = useRef(false);

  const send = useCallback(
    async (raw: unknown): Promise<boolean> => {
      const parsed = packageCommandSchema.safeParse(raw);
      if (!parsed.success) {
        setCommandError(parsed.error.issues[0]?.message ?? "Ugyldige data – ikke sendt.");
        return false;
      }
      setCommandError(null);
      try {
        await onCommand(parsed.data);
        return true;
      } catch (e) {
        setCommandError(e instanceof Error ? e.message : "Noe gikk galt. Prøv igjen.");
        return false;
      }
    },
    [onCommand],
  );

  /* ---------- utkast: startverdi fra server, gamle 1.1-svar eller tom ---------- */

  const initialDraft = useCallback(
    (key: string, meta: CardMeta): DialogInput => {
      const stored = storedByKey.get(key);
      if (stored) return inputOf(stored);
      if (meta.target === "question") {
        const legacy = state.answers.find((a) => safeKey("q_", a.key) === key);
        if (legacy)
          return {
            key,
            ...meta,
            intent: "add",
            replacesFactId: null,
            text: legacy.text,
            disposition: legacy.disposition,
          };
      }
      return {
        key,
        ...meta,
        intent: meta.target === "highlight" ? "wording" : "add",
        replacesFactId: null,
        text: "",
        disposition: "answered",
      };
    },
    [storedByKey, state.answers],
  );

  const draftFor = (key: string, meta: CardMeta) => drafts[key] ?? initialDraft(key, meta);

  const updateDraft = (key: string, meta: CardMeta, patch: Partial<DialogInput>) => {
    if (!drafts[key] || (storedByKey.get(key) && sameInput(drafts[key], storedByKey.get(key)!)))
      baseVersionsRef.current[key] = storedByKey.get(key)?.sourceVersion ?? 0;
    setMetaByKey((m) => (m[key] ? m : { ...m, [key]: meta }));
    setDrafts((d) => ({ ...d, [key]: { ...(d[key] ?? initialDraft(key, meta)), ...patch } }));
    setSaveState((s) => {
      if (!s[key]) return s;
      const { [key]: _drop, ...rest } = s;
      return rest;
    });
  };

  const isDirty = (key: string) => {
    const d = drafts[key];
    if (!d) return false;
    const stored = storedByKey.get(key);
    return !stored || !sameInput(stored, d);
  };

  /* ---------- autolagring med kvittering fra serveren ---------- */

  const saveKey = useCallback(
    async (key: string) => {
      const draft = drafts[key];
      if (!draft) return;
      const s = stateRef.current;
      const stored = s.dialog?.items.find((i) => i.key === key);
      const expectedSourceVersion = dialogSaveSourceVersion(
        stored,
        lastSentRef.current[key],
        baseVersionsRef.current[key],
      );
      setSaveState((st) => ({ ...st, [key]: "saving" }));
      lastSentRef.current[key] = draft;
      const ok = await send({
        command: "saveDialogItem",
        packageId: s.id,
        expectedVersion: s.version,
        expectedSourceVersion,
        item: draft,
      });
      setSaveState((st) => {
        const { [key]: _drop, ...rest } = st;
        return ok ? rest : { ...rest, [key]: "error" };
      });
    },
    [drafts, send],
  );

  const dirtyKeys = Object.keys(drafts).filter(isDirty);
  const dirtySignature = JSON.stringify(dirtyKeys.map((k) => [k, drafts[k]]));
  useEffect(() => {
    if (!dirtyKeys.length) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirtyKeys.length]);

  useEffect(() => {
    if (locked || inFlightRef.current) return;
    const pending = dirtyKeys.filter((k) => {
      const st = saveState[k];
      if (st === "error" || st === "saving" || st === "unconfirmed") return false;
      const sent = lastSentRef.current[k];
      const d = drafts[k];
      return !(sent && d && sameInput(sent, d));
    });
    // Sendt, men serveren returnerte ikke samme innhold: ikke send på nytt i en løkke
    dirtyKeys.forEach((k) => {
      const sent = lastSentRef.current[k];
      const d = drafts[k];
      if (sent && d && sameInput(sent, d) && !saveState[k])
        setSaveState((s) => ({ ...s, [k]: "unconfirmed" }));
    });
    if (pending.length === 0) return;
    const t = setTimeout(async () => {
      inFlightRef.current = true;
      await saveKey(pending[0]);
      inFlightRef.current = false;
    }, AUTOSAVE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirtySignature, locked, state.version, saveState]);

  const retrySave = (key: string) => {
    baseVersionsRef.current[key] =
      stateRef.current.dialog?.items.find((i) => i.key === key)?.sourceVersion ?? 0;
    delete lastSentRef.current[key];
    void saveKey(key);
  };

  /* ---------- valg av høydepunkter ---------- */

  const [selection, setSelection] = useState<string[] | null>(null);
  const [selectionState, setSelectionState] = useState<"saving" | "error" | null>(null);
  const currentSelection = selection ?? state.selectedFactIds;
  const selectionSaved =
    selection === null ||
    (selection.length === state.selectedFactIds.length &&
      selection.every((x) => state.selectedFactIds.includes(x)));

  const toggleSelected = async (factId: string) => {
    const next = currentSelection.includes(factId)
      ? currentSelection.filter((x) => x !== factId)
      : [...currentSelection, factId];
    setSelection(next);
    setSelectionState("saving");
    const s = stateRef.current;
    const ok = await send({
      command: "saveDialogSelection",
      packageId: s.id,
      expectedVersion: s.version,
      selectedFactIds: next,
    });
    setSelectionState(ok ? null : "error");
  };

  /* ---------- fremdrift ---------- */

  const writtenCount = items.filter(
    (i) => i.text.trim() !== "" || i.disposition !== "answered",
  ).length;
  const confirmedCount = state.factChanges.filter((c) => c.status === "confirmed").length;
  const pendingFacts = state.factChanges.filter((c) => c.status === "pending");

  /* ---------- kortkontekst ---------- */

  const openCard = (key: string, meta: CardMeta) => {
    setMetaByKey((m) => (m[key] ? m : { ...m, [key]: meta }));
    setView({ kind: "card", key });
  };

  const metaFor = (key: string): CardMeta | null => {
    const stored = storedByKey.get(key);
    if (stored) return { target: stored.target, targetId: stored.targetId };
    return metaByKey[key] ?? null;
  };

  const freeKeys = Array.from(
    new Set([
      ...items.filter((i) => i.target === "free").map((i) => i.key),
      ...Object.entries(metaByKey)
        .filter(([, m]) => m.target === "free")
        .map(([k]) => k),
    ]),
  );

  /* ------------------------------------------------------------------ */

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 pb-24">
      <StatusBar
        state={state}
        busy={busy}
        written={writtenCount}
        confirmed={confirmedCount}
        unsaved={dirtyKeys.length}
        onRetryRun={(runId) => void send({ command: "retryRun", packageId: state.id, runId })}
      />

      {commandError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div className="flex-1">
            <p>{commandError}</p>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setCommandError(null)} aria-label="Lukk">
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      <nav className="flex flex-wrap gap-2" aria-label="Deler av gjennomgangen">
        <Button
          size="sm"
          variant={view.kind === "overview" ? "default" : "outline"}
          onClick={() => setView({ kind: "overview" })}
        >
          Oversikt
        </Button>
        {state.questions.length > 0 && (
          <Button
            size="sm"
            variant={view.kind === "questions" ? "default" : "outline"}
            onClick={() => setView({ kind: "questions", index: 0 })}
          >
            Spørsmål ({state.questions.length})
          </Button>
        )}
        <Button
          size="sm"
          variant={view.kind === "finish" ? "default" : "outline"}
          onClick={() => setView({ kind: "finish" })}
        >
          Fullfør
        </Button>
      </nav>

      {view.kind === "overview" && (
        <Overview
          state={state}
          factById={factById}
          coverageByReq={coverageByReq}
          storedByKey={storedByKey}
          selection={currentSelection}
          selectionState={selectionState}
          selectionSaved={selectionSaved}
          locked={locked}
          freeKeys={freeKeys}
          onToggle={(id) => void toggleSelected(id)}
          onOpen={openCard}
          onNewFree={() => openCard(freeKey(), { target: "free", targetId: "" })}
        />
      )}

      {view.kind === "card" &&
        (() => {
          const meta = metaFor(view.key);
          if (!meta)
            return (
              <Card>
                <CardContent className="p-4 text-sm">
                  Kortet finnes ikke lenger.{" "}
                  <Button variant="link" onClick={() => setView({ kind: "overview" })}>
                    Til oversikten
                  </Button>
                </CardContent>
              </Card>
            );
          return (
            <ItemCard
              key={view.key}
              itemKey={view.key}
              meta={meta}
              state={state}
              question={null}
              draft={draftFor(view.key, meta)}
              stored={storedByKey.get(view.key) ?? null}
              dirty={isDirty(view.key)}
              saveState={saveState[view.key]}
              locked={locked}
              factById={factById}
              changeByKey={changeByKey}
              coverageByReq={coverageByReq}
              onChange={(p) => updateDraft(view.key, meta, p)}
              onRetrySave={() => retrySave(view.key)}
              send={send}
              header={
                <Button variant="ghost" size="sm" onClick={() => setView({ kind: "overview" })}>
                  <ArrowLeft className="mr-1 h-4 w-4" /> Oversikt
                </Button>
              }
            />
          );
        })()}

      {view.kind === "questions" &&
        (() => {
          const total = state.questions.length;
          const idx = Math.min(view.index, Math.max(total - 1, 0));
          const q = state.questions[idx];
          if (!q)
            return <p className="text-sm text-muted-foreground">Ingen spørsmål i denne pakken.</p>;
          const key = questionKey(q);
          const meta: CardMeta = { target: "question", targetId: q.key };
          return (
            <ItemCard
              key={key}
              itemKey={key}
              meta={meta}
              state={state}
              question={q}
              draft={draftFor(key, meta)}
              stored={storedByKey.get(key) ?? null}
              dirty={isDirty(key)}
              saveState={saveState[key]}
              locked={locked}
              factById={factById}
              changeByKey={changeByKey}
              coverageByReq={coverageByReq}
              onChange={(p) => updateDraft(key, meta, p)}
              onRetrySave={() => retrySave(key)}
              send={send}
              header={
                <div className="flex w-full flex-col gap-2">
                  <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>
                      Spørsmål {idx + 1} av {total}
                      {q.required ? " · må besvares" : " · valgfritt"}
                    </span>
                  </div>
                  <Progress value={((idx + 1) / total) * 100} aria-label="Fremdrift i spørsmål" />
                </div>
              }
              footer={
                <div className="sticky bottom-0 z-10 flex justify-between gap-2 border-t bg-background p-3">
                  <Button
                    variant="outline"
                    disabled={idx === 0}
                    onClick={() => setView({ kind: "questions", index: idx - 1 })}
                  >
                    <ArrowLeft className="mr-1 h-4 w-4" /> Tilbake
                  </Button>
                  {idx < total - 1 ? (
                    <Button onClick={() => setView({ kind: "questions", index: idx + 1 })}>
                      Neste <ArrowRight className="ml-1 h-4 w-4" />
                    </Button>
                  ) : (
                    <Button onClick={() => setView({ kind: "finish" })}>
                      Til oppsummering <ArrowRight className="ml-1 h-4 w-4" />
                    </Button>
                  )}
                </div>
              }
            />
          );
        })()}

      {view.kind === "finish" && (
        <FinishView
          state={state}
          items={items}
          factById={factById}
          selection={currentSelection}
          dirtyCount={dirtyKeys.length}
          locked={locked}
          onOpenQuestion={(i) => setView({ kind: "questions", index: i })}
          onOpenItem={(item) => {
            const index = state.questions.findIndex(
              (q) => item.target === "question" && q.key === item.targetId,
            );
            if (index >= 0) setView({ kind: "questions", index });
            else openCard(item.key, { target: item.target, targetId: item.targetId });
          }}
          send={send}
          onFinish={() =>
            void send({
              command: "finishDialog",
              packageId: state.id,
              expectedVersion: state.version,
            })
          }
          onGenerateCv={() =>
            void send({
              command: "generateCv",
              packageId: state.id,
              expectedVersion: state.version,
            })
          }
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Statuslinje                                                         */
/* ------------------------------------------------------------------ */

function StatusBar({
  state,
  busy,
  written,
  confirmed,
  unsaved,
  onRetryRun,
}: {
  state: ApplicationPackageView;
  busy: boolean;
  written: number;
  confirmed: number;
  unsaved: number;
  onRetryRun: (runId: string) => void;
}) {
  const running = state.status === "running";
  return (
    <div className="flex flex-col gap-2 px-1" role="status">
      {(running || busy) && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {running || busy ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-muted-foreground" aria-hidden />
          )}
          <span aria-live="polite" className="font-medium">
            {running
              ? "Arbeider – du kan lese, teksten din beholdes."
              : busy
                ? "Sender …"
                : state.nextAction}
          </span>
        </div>
      )}
      {running && <p className="text-sm text-muted-foreground">{state.nextAction}</p>}
      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
        <Badge variant="secondary">{written} svar skrevet</Badge>
        <Badge variant="secondary">{confirmed} nye opplysninger bekreftet</Badge>
        {unsaved > 0 && <Badge variant="outline">{unsaved} ikke lagret ennå</Badge>}
      </div>
      {state.error && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          <AlertCircle className="h-4 w-4" /> {state.error.message}
          {state.error.retryable && state.activeRun && (
            <Button size="sm" variant="outline" onClick={() => onRetryRun(state.activeRun!.id)}>
              <RotateCcw className="mr-1 h-4 w-4" /> Prøv igjen
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Oversikt                                                            */
/* ------------------------------------------------------------------ */

function Overview({
  state,
  factById,
  coverageByReq,
  storedByKey,
  selection,
  selectionState,
  selectionSaved,
  locked,
  freeKeys,
  onToggle,
  onOpen,
  onNewFree,
}: {
  state: ApplicationPackageView;
  factById: Map<string, Fact>;
  coverageByReq: Map<string, Coverage>;
  storedByKey: Map<string, DialogItem>;
  selection: string[];
  selectionState: "saving" | "error" | null;
  selectionSaved: boolean;
  locked: boolean;
  freeKeys: string[];
  onToggle: (factId: string) => void;
  onOpen: (key: string, meta: CardMeta) => void;
  onNewFree: () => void;
}) {
  const highlights = state.matching?.highlights ?? [];
  const requirements = state.analysis?.requirements ?? [];
  const status = (key: string) => {
    const s = storedByKey.get(key);
    if (!s) return null;
    if (s.acceptedHash && s.proposal?.hash === s.acceptedHash) return "Ferdig";
    if (s.disposition === "skipped") return "Hoppet over";
    if (s.proposal && s.proposal.sourceVersion === s.sourceVersion) return "Forslag klart";
    if (s.proposal) return "Utdatert forslag";
    return "Utkast lagret";
  };

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Dette vil vi fremheve – og hvorfor</CardTitle>
          <CardDescription>
            Velg hva som skal vises. Du trenger ikke åpne alt.{" "}
            <span aria-live="polite">
              {selectionState === "saving"
                ? "Lagrer valg …"
                : selectionState === "error"
                  ? "Valget ble ikke lagret – trykk igjen."
                  : selectionSaved
                    ? ""
                    : "Venter på lagring …"}
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {highlights.length === 0 && (
            <p className="text-sm text-muted-foreground">Ingen forslag til fremheving ennå.</p>
          )}
          <details>
            <summary className="cursor-pointer text-sm font-medium">
              Se og korriger anbefalte høydepunkter ({highlights.length})
            </summary>
            <div className="mt-3 space-y-2">
              {highlights.map((h) => {
                const fact = factById.get(h.factId);
                const key = highlightKey(h.factId);
                const on = selection.includes(h.factId);
                const st = status(key);
                return (
                  <div key={h.factId} className="rounded-md border p-3">
                    <div className="flex items-start gap-3">
                      <Button
                        size="sm"
                        variant={on ? "default" : "outline"}
                        disabled={locked}
                        aria-pressed={on}
                        onClick={() => onToggle(h.factId)}
                      >
                        {on ? "Vises" : "Vises ikke"}
                      </Button>
                      <div className="flex-1 text-sm">
                        <p className="font-medium line-clamp-2">{fact?.content ?? "Opplysning"}</p>
                        <p className="text-muted-foreground">{h.reason}</p>
                        <ConfirmationLine fact={fact} />
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      {st ? <Badge variant="outline">{st}</Badge> : <span />}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onOpen(key, { target: "highlight", targetId: h.factId })}
                      >
                        <Pencil className="mr-1 h-4 w-4" /> Suppler eller korriger
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </details>
          <details>
            <summary className="cursor-pointer text-sm font-medium">
              Velg andre opplysninger fra karrieregrunnlaget ({state.facts.length})
            </summary>
            <div className="mt-3 max-h-72 space-y-2 overflow-y-auto">
              {state.facts.map((f) => (
                <label key={f.id} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={selection.includes(f.id)}
                    disabled={locked}
                    onChange={() => onToggle(f.id)}
                  />
                  <span>
                    {f.content}
                    <ConfirmationLine fact={f} />
                  </span>
                </label>
              ))}
            </div>
          </details>
        </CardContent>
      </Card>

      {state.purpose === "tailored" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Krav i annonsen</CardTitle>
            <CardDescription>
              Vurderingene er foreløpige. Du kan supplere eller korrigere hvert krav, men må ikke.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <details>
              <summary className="cursor-pointer text-sm font-medium">
                Se og korriger foreløpige treff ({requirements.length})
              </summary>
              <div className="mt-3 space-y-2">
                {requirements.map((r) => {
                  const cov = coverageByReq.get(r.id);
                  const previous = state.previousMatching?.coverage.find(
                    (c) => c.requirementId === r.id,
                  );
                  const key = requirementKey(r.id);
                  const st = status(key);
                  return (
                    <div key={r.id} className="rounded-md border p-3 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary">{IMPORTANCE_LABEL[r.importance]}</Badge>
                        {cov && <Badge variant="outline">{COVERAGE_LABEL[cov.status]}</Badge>}
                        {previous &&
                          cov &&
                          (previous.status !== cov.status || previous.reason !== cov.reason) && (
                            <Badge variant="secondary">Oppdatert vurdering</Badge>
                          )}
                        {st && <Badge variant="outline">{st}</Badge>}
                      </div>
                      <p className="mt-2 font-medium">{r.text}</p>
                      {cov && (
                        <details className="mt-1 text-muted-foreground">
                          <summary className="cursor-pointer">Hvorfor</summary>
                          <p className="mt-1">{cov.reason}</p>
                          {previous && (
                            <p className="mt-1">
                              Tidligere: {COVERAGE_LABEL[previous.status]}. {previous.reason}
                            </p>
                          )}
                          <p className="mt-1 italic">«{r.quote}»</p>
                        </details>
                      )}
                      <div className="mt-2 flex justify-end">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onOpen(key, { target: "requirement", targetId: r.id })}
                        >
                          <Pencil className="mr-1 h-4 w-4" /> Suppler eller korriger
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </details>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Noe vi har oversett?</CardTitle>
          <CardDescription>Legg til et eget innspill med noen stikkord.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {freeKeys.map((k) => (
            <Button
              key={k}
              variant="outline"
              className="justify-between"
              onClick={() => onOpen(k, { target: "free", targetId: "" })}
            >
              <span className="truncate">
                {storedByKey.get(k)?.text.slice(0, 60) || "Nytt innspill"}
              </span>
              {status(k) && <Badge variant="secondary">{status(k)}</Badge>}
            </Button>
          ))}
          <Button variant="outline" onClick={onNewFree}>
            <Plus className="mr-1 h-4 w-4" /> Legg til noe nytt
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function ConfirmationLine({ fact }: { fact: Fact | undefined }) {
  if (!fact) return null;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1">
        <Check className="h-3 w-3" /> Bekreftet av deg
      </span>
      {hasDocumentation(fact) && (
        <span className="inline-flex items-center gap-1">
          <Paperclip className="h-3 w-3" /> Dokumentasjon tilknyttet
        </span>
      )}
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* Ett kort                                                            */
/* ------------------------------------------------------------------ */

function ItemCard({
  itemKey,
  meta,
  state,
  question,
  draft,
  stored,
  dirty,
  saveState,
  locked,
  factById,
  changeByKey,
  coverageByReq,
  onChange,
  onRetrySave,
  send,
  header,
  footer,
}: {
  itemKey: string;
  meta: CardMeta;
  state: ApplicationPackageView;
  question: PackageQuestion | null;
  draft: DialogInput;
  stored: DialogItem | null;
  dirty: boolean;
  saveState: SaveState | undefined;
  locked: boolean;
  factById: Map<string, Fact>;
  changeByKey: Map<string, FactChangeView>;
  coverageByReq: Map<string, Coverage>;
  onChange: (patch: Partial<DialogInput>) => void;
  onRetrySave: () => void;
  send: (raw: unknown) => Promise<boolean>;
  header?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const dispositions = dispositionsFor(meta.target, question);
  const requirement =
    meta.target === "requirement"
      ? state.analysis?.requirements.find((r) => r.id === meta.targetId)
      : undefined;
  const highlightFact = meta.target === "highlight" ? factById.get(meta.targetId) : undefined;
  const isLegacy =
    !stored &&
    meta.target === "question" &&
    state.answers.some((a) => safeKey("q_", a.key) === itemKey);

  const saved = !!stored && !dirty;
  const proposal = stored?.proposal ?? null;
  const [editingSource, setEditingSource] = useState(false);
  useEffect(() => setEditingSource(false), [proposal?.hash]);
  const proposalCurrent =
    !dirty && !!proposal && !!stored && proposal.sourceVersion === stored.sourceVersion;
  const needsAi = NEEDS_AI.includes(draft.disposition) && draft.text.trim() !== "";
  const textMissing = NEEDS_TEXT.includes(draft.disposition) && draft.text.trim() === "";
  const correctMissing = draft.intent === "correct" && !draft.replacesFactId;

  const canPropose = saved && needsAi && !correctMissing && !proposalCurrent && !locked && !!stored;

  const title =
    question?.text ??
    requirement?.text ??
    (highlightFact ? highlightFact.content : "Eget innspill");

  return (
    <Card>
      <CardHeader className="gap-2">
        {header}
        <CardTitle className="text-lg leading-snug">{title}</CardTitle>
        {question && (
          <>
            <CardDescription>Hvorfor vi spør: {question.why}</CardDescription>
            <p className="text-xs text-muted-foreground">
              Opplysninger du bekrefter selv, kan brukes i CV og søknadsbrev. Dokumentasjon er
              frivillig.
            </p>
          </>
        )}
        {requirement && (
          <CardDescription>
            Foreløpig vurdering:{" "}
            {COVERAGE_LABEL[coverageByReq.get(requirement.id)?.status ?? "unresolved"]}. Dette er
            ikke en fasit.
            {requirement.mandatoryCredential &&
              " Formelt krav: påstand om at du har det nå brukes bare hvis du bekrefter det."}
          </CardDescription>
        )}
        {highlightFact && <ConfirmationLine fact={highlightFact} />}
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <details open={editingSource || !proposalCurrent} className="rounded border p-3">
          <summary className="cursor-pointer text-sm font-medium">Dine stikkord og valg</summary>
          <div className="mt-3 space-y-4">
            {isLegacy && (
              <p className="rounded-md bg-muted p-2 text-sm">
                Dette er svaret ditt fra en tidligere versjon. Det lagres som utkast når du
                redigerer.
                <Button size="sm" variant="link" onClick={() => onChange({ text: draft.text })}>
                  Lagre som utkast nå
                </Button>
              </p>
            )}

            {meta.target !== "question" && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-sm font-medium">Hva vil du gjøre?</legend>
                <div className="flex flex-wrap gap-2">
                  {(["wording", "correct", "add"] as Intent[]).map((i) => (
                    <Button
                      key={i}
                      size="sm"
                      variant={draft.intent === i ? "default" : "outline"}
                      aria-pressed={draft.intent === i}
                      onClick={() =>
                        onChange({
                          intent: i,
                          replacesFactId:
                            i === "correct"
                              ? (draft.replacesFactId ?? (highlightFact ? highlightFact.id : null))
                              : null,
                          disposition: "answered",
                        })
                      }
                    >
                      {INTENT_LABEL[i].title}
                    </Button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">{INTENT_LABEL[draft.intent].help}</p>
              </fieldset>
            )}

            {draft.intent === "correct" && (
              <div className="flex flex-col gap-2">
                <label className="text-sm font-medium" htmlFor={`${itemKey}-fact`}>
                  Hvilken opplysning er feil?
                </label>
                <Select
                  value={draft.replacesFactId ?? undefined}
                  onValueChange={(v) => onChange({ replacesFactId: v })}
                >
                  <SelectTrigger id={`${itemKey}-fact`}>
                    <SelectValue placeholder="Velg opplysning" />
                  </SelectTrigger>
                  <SelectContent>
                    {state.facts.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.content.slice(0, 90)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {draft.replacesFactId && (
                  <div className="grid gap-2 text-sm sm:grid-cols-2">
                    <div className="rounded-md border p-2">
                      <p className="text-xs text-muted-foreground">Før</p>
                      <p>
                        {factById.get(draft.replacesFactId)?.content ??
                          stored?.before?.content ??
                          "Ukjent opplysning"}
                      </p>
                    </div>
                    <div className="rounded-md border p-2">
                      <p className="text-xs text-muted-foreground">Etter (ditt forslag)</p>
                      <p>{draft.text.trim() || "Skriv hva som er riktig nedenfor."}</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {dispositions.length > 1 && (
              <fieldset className="flex flex-wrap gap-2">
                <legend className="sr-only">Type svar</legend>
                {dispositions.map((d) => (
                  <Button
                    key={d}
                    size="sm"
                    variant={draft.disposition === d ? "default" : "outline"}
                    aria-pressed={draft.disposition === d}
                    onClick={() => onChange({ disposition: d })}
                  >
                    {DISPOSITION_LABEL[d]}
                  </Button>
                ))}
              </fieldset>
            )}

            {draft.disposition !== "skipped" && (
              <div className="flex flex-col gap-1">
                <label className="text-sm font-medium" htmlFor={`${itemKey}-text`}>
                  {NEEDS_TEXT.includes(draft.disposition)
                    ? "Skriv i stikkord"
                    : "Kommentar (valgfritt)"}
                </label>
                <Textarea
                  id={`${itemKey}-text`}
                  rows={5}
                  value={draft.text}
                  maxLength={5000}
                  onChange={(e) => onChange({ text: e.target.value })}
                  placeholder={
                    question?.kind === "motivation"
                      ? "Stikkord holder. Hva gjør denne jobben interessant for deg?"
                      : "Stikkord holder. Beskriv det du vil at vi skal vite."
                  }
                />
                {question?.kind === "result" && (
                  <p className="text-xs text-muted-foreground">
                    Kvalitative resultater er like gyldige. Ikke gjett tall – velg «Kan ikke
                    tallfeste» om du ikke vet.
                  </p>
                )}
              </div>
            )}
          </div>
        </details>
        {(saveState === "error" || saveState === "unconfirmed") &&
          stored &&
          !sameInput(stored, draft) && (
            <details className="rounded border p-2 text-sm">
              <summary>Se siste lagrede versjon før du prøver igjen</summary>
              <p className="whitespace-pre-wrap">{stored.text}</p>
              <p>Prøv å lagre igjen vil lagre utkastet ditt som en ny versjon.</p>
            </details>
          )}
        <SaveIndicator
          saved={saved}
          dirty={dirty}
          state={saveState}
          locked={locked}
          onRetry={onRetrySave}
        />

        {needsAi && (
          <div className="flex flex-col gap-1">
            <Button
              disabled={!canPropose}
              onClick={() =>
                stored &&
                void send({
                  command: "proposeDialogItem",
                  packageId: state.id,
                  expectedVersion: state.version,
                  key: itemKey,
                  sourceVersion: stored.sourceVersion,
                })
              }
            >
              <Sparkles className="mr-1 h-4 w-4" /> Lag forslag til formulering
            </Button>
            <p className="text-xs text-muted-foreground">
              {!saved
                ? "Blir tilgjengelig når utkastet er lagret."
                : correctMissing
                  ? "Velg hvilken opplysning som skal rettes først."
                  : proposalCurrent
                    ? "Forslaget nedenfor gjelder dette utkastet."
                    : "Forslaget lages først når du trykker."}
            </p>
          </div>
        )}
        {!needsAi && saved && !textMissing && draft.disposition !== "answered" && (
          <p className="text-sm text-muted-foreground">Svaret er lagret.</p>
        )}

        {proposal && (
          <ProposalView
            itemKey={itemKey}
            state={state}
            stored={stored!}
            current={proposalCurrent}
            locked={locked}
            changeByKey={changeByKey}
            send={send}
            onUseAsDraft={() => {
              setEditingSource(true);
              onChange({
                text: proposal.formulation,
                disposition: "answered",
                replacesFactId:
                  draft.intent === "correct"
                    ? (state.factChanges.find((f) => f.key === proposal.facts[0]?.key)?.atomId ??
                      draft.replacesFactId)
                    : null,
              });
            }}
          />
        )}

        {meta.target !== "question" && draft.disposition !== "skipped" && (
          <Button
            variant="ghost"
            disabled={locked}
            onClick={() =>
              onChange({ disposition: "skipped", intent: "wording", replacesFactId: null })
            }
          >
            Ikke bruk dette innspillet
          </Button>
        )}
        {footer}
      </CardContent>
    </Card>
  );
}

function SaveIndicator({
  saved,
  dirty,
  state,
  locked,
  onRetry,
}: {
  saved: boolean;
  dirty: boolean;
  state: SaveState | undefined;
  locked: boolean;
  onRetry: () => void;
}) {
  if (state === "error" || state === "unconfirmed")
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
        <AlertCircle className="h-4 w-4 text-destructive" />
        <span>
          {state === "error"
            ? "Ikke lagret. Teksten din er beholdt her."
            : "Serveren bekreftet ikke samme tekst. Teksten din er beholdt her."}
        </span>
        <Button size="sm" variant="outline" disabled={locked} onClick={onRetry}>
          <RotateCcw className="mr-1 h-4 w-4" /> Prøv å lagre igjen
        </Button>
      </div>
    );
  return (
    <p className="text-xs text-muted-foreground" aria-live="polite">
      {state === "saving" ? (
        <span className="inline-flex items-center gap-1">
          <Loader2 className="h-3 w-3 animate-spin" /> Lagrer …
        </span>
      ) : saved ? (
        <span className="inline-flex items-center gap-1">
          <Check className="h-3 w-3" /> Lagret
        </span>
      ) : dirty ? (
        locked ? (
          "Lagres når arbeidet er ferdig."
        ) : (
          "Ikke lagret ennå."
        )
      ) : (
        ""
      )}
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* Forslag og faktagodkjenning                                         */
/* ------------------------------------------------------------------ */

function ProposalView({
  itemKey,
  state,
  stored,
  current,
  locked,
  changeByKey,
  send,
  onUseAsDraft,
}: {
  itemKey: string;
  state: ApplicationPackageView;
  stored: DialogItem;
  current: boolean;
  locked: boolean;
  changeByKey: Map<string, FactChangeView>;
  send: (raw: unknown) => Promise<boolean>;
  onUseAsDraft: () => void;
}) {
  const proposal = stored.proposal!;
  const statuses = proposal.facts.map((f) => changeByKey.get(f.key)?.status ?? null);
  const allConfirmed = statuses.every((s) => s === "confirmed");
  const anyExcluded = statuses.some((s) => s === "excluded");
  const accepted = stored.acceptedHash === proposal.hash;

  return (
    <section
      className="flex flex-col gap-3 rounded-md border bg-muted/30 p-3"
      aria-label="Forslag til formulering"
    >
      <div className="flex flex-wrap items-center gap-2">
        {!current && <Badge variant="outline">Utdatert – svaret er endret</Badge>}
        {accepted && <Badge>Brukes i søknaden</Badge>}
      </div>

      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs text-muted-foreground">Ditt svar</p>
          <p className="whitespace-pre-wrap">{stored.text || "–"}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Forslag til formulering</p>
          <p className="whitespace-pre-wrap">{proposal.formulation || "–"}</p>
        </div>
      </div>

      {proposal.facts.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Opplysninger som foreslås lagt til i profilen din</p>
          <p className="text-xs text-muted-foreground">
            Det holder at du bekrefter dem. Dokumentasjon er frivillig og kan kobles til senere.
          </p>
          {proposal.facts.map((f) => (
            <FactProposal
              key={f.key}
              fact={f}
              knownFacts={state.facts}
              change={changeByKey.get(f.key) ?? null}
              locked={locked || !current}
              onDecide={(confirm, edited) =>
                void send({
                  command: "confirmFactChanges",
                  packageId: state.id,
                  expectedVersion: state.version,
                  changes: [edited ? { key: f.key, confirm, edited } : { key: f.key, confirm }],
                })
              }
            />
          ))}
        </div>
      )}

      {anyExcluded && (
        <p className="text-sm text-muted-foreground">
          Du har avvist en opplysning. Rediger stikkordene og lag et nytt forslag, så tas den ikke
          med.
        </p>
      )}

      {accepted && (
        <Button variant="outline" disabled={locked} onClick={onUseAsDraft}>
          <Pencil className="mr-1 h-4 w-4" />
          Endre formuleringen
        </Button>
      )}
      {!accepted && (
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={!current || !allConfirmed || locked || anyExcluded}
            onClick={() =>
              void send({
                command: "acceptDialogItem",
                packageId: state.id,
                expectedVersion: state.version,
                key: itemKey,
                proposalHash: proposal.hash,
              })
            }
          >
            <Check className="mr-1 h-4 w-4" /> Bruk formuleringen
          </Button>
          <Button variant="outline" disabled={locked} onClick={onUseAsDraft}>
            <Pencil className="mr-1 h-4 w-4" /> Endre teksten selv
          </Button>
        </div>
      )}
      {!accepted && current && !allConfirmed && !anyExcluded && proposal.facts.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Godkjenn eller rediger opplysningene over før formuleringen kan brukes.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        «Endre teksten selv» gjør forslaget til et nytt utkast. Endrede påstander sjekkes på nytt.
      </p>
    </section>
  );
}

function FactProposal({
  fact,
  knownFacts,
  change,
  locked,
  onDecide,
}: {
  fact: PackageFactChange;
  knownFacts: Fact[];
  change: FactChangeView | null;
  locked: boolean;
  onDecide: (confirm: boolean, edited?: PackageFactChange) => void;
}) {
  const [editing, setEditing] = useState(false);
  const base = change ? stripStatus(change) : fact;
  const [content, setContent] = useState(base.content);
  const [atomType, setAtomType] = useState(base.atomType);
  const [parentId, setParentId] = useState(base.parentId);
  const period = formatPeriod(base);
  const status = change?.status ?? null;
  const proposedCategory = factCategory(fact.atomType);
  const selectedCategory = factCategory(editing ? atomType : base.atomType);

  return (
    <div className="rounded-md border bg-background p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">
          {status === "confirmed"
            ? selectedCategory.label
            : `Foreslått kategori: ${proposedCategory.label}`}
        </Badge>
        {base.isEstimate && <Badge variant="outline">Anslag</Badge>}
        {period && <span className="text-xs text-muted-foreground">{period}</span>}
        {status === "confirmed" && <Badge>Bekreftet av deg</Badge>}
        {status === "excluded" && <Badge variant="secondary">Avvist</Badge>}
        {status === null && <Badge variant="secondary">Venter på registrering</Badge>}
      </div>

      {editing ? (
        <div className="mt-2 flex flex-col gap-2">
          <Label htmlFor={fact.key + "-type"}>Kategori</Label>
          <Select
            value={selectedCategory.id}
            disabled={!!base.replacesFactId}
            onValueChange={(v) => {
              const nextType = atomTypeForCategory(v as FactCategoryId, base.atomType);
              if (nextType !== atomType) {
                setAtomType(nextType);
                setParentId(null);
              }
            }}
          >
            <SelectTrigger id={fact.key + "-type"} aria-describedby={fact.key + "-category-help"}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FACT_CATEGORIES.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {category.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p id={fact.key + "-category-help"} className="text-xs text-muted-foreground">
            {selectedCategory.help}
          </p>
          {["achievement", "metric", "skill"].includes(atomType) && (
            <>
              <Label htmlFor={fact.key + "-parent"}>
                {atomType === "metric"
                  ? "Knytt til resultat (valgfritt)"
                  : "Knytt til rolle eller erfaring (valgfritt)"}
              </Label>
              <Select
                value={parentId ?? "none"}
                onValueChange={(v) => setParentId(v === "none" ? null : v)}
              >
                <SelectTrigger id={fact.key + "-parent"}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Ingen bestemt kobling</SelectItem>
                  {knownFacts
                    .filter((f) => f.type === (atomType === "metric" ? "achievement" : "role"))
                    .map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.content.slice(0, 90)}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </>
          )}
          <Input
            value={content}
            maxLength={2000}
            onChange={(e) => setContent(e.target.value)}
            aria-label="Rediger opplysning"
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={locked || content.trim() === ""}
              onClick={() => {
                onDecide(true, {
                  ...base,
                  atomType,
                  parentId,
                  parentFactKey: atomType === base.atomType ? base.parentFactKey : null,
                  content: content.trim(),
                });
                setEditing(false);
              }}
            >
              Godkjenn redigert
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Avbryt
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-1 text-xs text-muted-foreground">{selectedCategory.help}</p>
          <p className="mt-2 font-medium">{base.content}</p>
        </>
      )}

      <p className="mt-1 text-xs text-muted-foreground">Fra svaret ditt: «{base.sourceQuote}»</p>
      {base.atomType === "certification" && (
        <p className="mt-1 text-xs text-muted-foreground">
          {base.structuredData.issuer ? `Utsteder: ${base.structuredData.issuer}. ` : ""}
          {base.structuredData.qualification_kind
            ? `Type: ${base.structuredData.qualification_kind}. `
            : ""}
          {base.structuredData.valid_until_text
            ? `Oppgitt gyldighet: ${base.structuredData.valid_until_text}.`
            : "Gyldighet er ikke oppgitt."}
        </p>
      )}

      {status === "pending" && !editing && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={locked} onClick={() => setEditing(true)}>
            <Pencil className="mr-1 h-4 w-4" /> Rediger
          </Button>
          <Button size="sm" disabled={locked} onClick={() => onDecide(true)}>
            <Check className="mr-1 h-4 w-4" /> Godkjenn
          </Button>
          <Button size="sm" variant="ghost" disabled={locked} onClick={() => onDecide(false)}>
            <X className="mr-1 h-4 w-4" /> Avvis
          </Button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Avslutning                                                          */
/* ------------------------------------------------------------------ */

function FinishView({
  state,
  items,
  factById,
  selection,
  dirtyCount,
  locked,
  onOpenQuestion,
  onOpenItem,
  send,
  onFinish,
  onGenerateCv,
}: {
  state: ApplicationPackageView;
  items: DialogItem[];
  factById: Map<string, Fact>;
  selection: string[];
  dirtyCount: number;
  locked: boolean;
  onOpenQuestion: (index: number) => void;
  onOpenItem: (item: DialogItem) => void;
  send: (raw: unknown) => Promise<boolean>;
  onFinish: () => void;
  onGenerateCv: () => void;
}) {
  const accepted = items.filter(
    (i) => i.acceptedHash && i.proposal && i.proposal.hash === i.acceptedHash,
  );
  const { missingRequired, unreviewedItems, pendingFacts, ready } = dialogReadiness(
    state.questions,
    items,
    state.factChanges,
    state.answers,
  );
  const finalized = !!state.dialog?.finalizedHash && state.status !== "running";
  const canFinish = !locked && dirtyCount === 0 && ready && selection.length > 0;
  const recommendedLanguage = suggestedDocumentLanguage(state.intake?.adText ?? "");
  const itemTitle = (item: DialogItem) => {
    const index = state.questions.findIndex(
      (q) => item.target === "question" && q.key === item.targetId,
    );
    if (index >= 0) return `Spørsmål ${index + 1}: ${state.questions[index].text}`;
    return item.target === "highlight"
      ? "Endring av en fremhevet opplysning"
      : item.target === "requirement"
        ? "Innspill til et stillingskrav"
        : "Ditt eget innspill";
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Oppsummering før CV</CardTitle>
        <CardDescription>
          Bekreft nye profilopplysninger og velg formuleringene du vil bruke. Dette er to separate
          valg. Spørsmål du har valgt å hoppe over, sperrer ikke CV-en.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {state.intake && (
          <div className="flex flex-col gap-2 rounded-md border p-3">
            <Label htmlFor="package-document-language">
              Språk på {state.purpose === "general" ? "CV-en" : "CV og søknadsbrev"}
            </Label>
            <Select
              value={state.intake.language}
              disabled={locked || state.phase > 1}
              onValueChange={(language) =>
                void send({
                  command: "setDocumentLanguage",
                  packageId: state.id,
                  expectedVersion: state.version,
                  language,
                })
              }
            >
              <SelectTrigger
                id="package-document-language"
                aria-describedby="package-document-language-help"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="no">Norsk</SelectItem>
                <SelectItem value="en">Engelsk</SelectItem>
              </SelectContent>
            </Select>
            <p id="package-document-language-help" className="text-xs text-muted-foreground">
              {recommendedLanguage && (
                <>
                  Anbefalt: {recommendedLanguage === "en" ? "Engelsk" : "Norsk"}, basert på
                  annonsens språk. Du kan velge et annet språk.{" "}
                </>
              )}
              Veiledningen og dialogen fortsetter på norsk. Svarene og godkjenningene dine beholdes
              når du bytter dokumentspråk.
            </p>
          </div>
        )}
        {!finalized && (!ready || dirtyCount > 0 || selection.length === 0) && (
          <section
            className="flex flex-col gap-3 rounded-md border bg-muted/30 p-3"
            aria-label="Dette gjenstår før CV"
          >
            <h3 className="font-medium">Dette gjenstår før du kan fortsette</h3>
            {dirtyCount > 0 && (
              <p>{dirtyCount} kort er ikke lagret ennå. Åpne svarene og prøv lagringen igjen.</p>
            )}
            {selection.length === 0 && (
              <p>Velg minst én profilopplysning for fremheving under «Oversikt».</p>
            )}
            {missingRequired.map(({ question, index }) => (
              <div key={question.key} className="rounded-md border bg-background p-3">
                <p className="font-medium">
                  Spørsmål {index + 1}: {question.text}
                </p>
                <p className="mt-1 text-muted-foreground">
                  Svar på spørsmålet eller velg «Usikker».
                </p>
                <Button
                  className="mt-2"
                  variant="outline"
                  disabled={locked}
                  onClick={() => onOpenQuestion(index)}
                >
                  Åpne spørsmålet
                </Button>
              </div>
            ))}
            {pendingFacts.length > 0 && (
              <section
                className="flex flex-col gap-2"
                aria-label="Profilopplysninger som venter på godkjenning"
              >
                <h4 className="font-medium">
                  Bekreft nye profilopplysninger ({pendingFacts.length})
                </h4>
                <p className="text-muted-foreground">
                  Les hver opplysning nedenfor. Godkjenn, rediger eller avvis den her. Din
                  bekreftelse er tilstrekkelig.
                </p>
                {pendingFacts.map((fact) => {
                  const item = items.find((i) => i.key === fact.answerKey);
                  return (
                    <div key={fact.key} className="flex flex-col gap-1">
                      {item && (
                        <p className="text-xs text-muted-foreground">Fra {itemTitle(item)}</p>
                      )}
                      <FactProposal
                        fact={fact}
                        change={fact}
                        knownFacts={state.facts}
                        locked={locked}
                        onDecide={(confirm, edited) =>
                          void send({
                            command: "confirmFactChanges",
                            packageId: state.id,
                            expectedVersion: state.version,
                            changes: [
                              edited
                                ? { key: fact.key, confirm, edited }
                                : { key: fact.key, confirm },
                            ],
                          })
                        }
                      />
                    </div>
                  );
                })}
              </section>
            )}
            {unreviewedItems.length > 0 && (
              <section
                className="flex flex-col gap-2"
                aria-label="Formuleringer som venter på gjennomgang"
              >
                <h4 className="font-medium">Velg formuleringer ({unreviewedItems.length})</h4>
                {unreviewedItems.map((item) => {
                  const proposal =
                    item.proposal?.sourceVersion === item.sourceVersion ? item.proposal : null;
                  const factsConfirmed =
                    !!proposal &&
                    proposal.facts.every((f) =>
                      state.factChanges.some((c) => c.key === f.key && c.status === "confirmed"),
                    );
                  const excluded = proposal?.facts.some((f) =>
                    state.factChanges.some((c) => c.key === f.key && c.status === "excluded"),
                  );
                  return (
                    <div
                      key={item.key}
                      className="flex flex-col gap-2 rounded-md border bg-background p-3"
                    >
                      <p className="font-medium">{itemTitle(item)}</p>
                      {proposal ? (
                        <>
                          <p className="whitespace-pre-wrap">{proposal.formulation}</p>
                          <p className="text-muted-foreground">
                            {excluded
                              ? "En opplysning er avvist. Endre svaret og lag et nytt forslag."
                              : factsConfirmed
                                ? "Formuleringen er ikke valgt ennå. Les den og velg om du vil bruke den."
                                : "Bekreft profilopplysningene over før du velger denne formuleringen."}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              disabled={locked || !factsConfirmed}
                              onClick={() =>
                                void send({
                                  command: "acceptDialogItem",
                                  packageId: state.id,
                                  expectedVersion: state.version,
                                  key: item.key,
                                  proposalHash: proposal.hash,
                                })
                              }
                            >
                              Bruk formuleringen
                            </Button>
                            <Button
                              variant="outline"
                              disabled={locked}
                              onClick={() => onOpenItem(item)}
                            >
                              Se eller endre svaret
                            </Button>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="text-muted-foreground">
                            Svaret er lagret, men mangler et forslag du kan godkjenne. Åpne svaret
                            og velg «Lag forslag til formulering».
                          </p>
                          <Button
                            className="self-start"
                            variant="outline"
                            disabled={locked}
                            onClick={() => onOpenItem(item)}
                          >
                            Åpne svaret og lag forslag
                          </Button>
                        </>
                      )}
                    </div>
                  );
                })}
              </section>
            )}
          </section>
        )}
        <section>
          <h3 className="mb-1 font-medium">Valgt for fremheving ({selection.length})</h3>
          <details>
            <summary className="cursor-pointer">Se hele utvalget</summary>
            <ul className="list-disc space-y-1 pl-5">
              {selection.map((id) => (
                <li key={id}>{factById.get(id)?.content ?? "Opplysning"}</li>
              ))}
            </ul>
          </details>
        </section>

        <section>
          <h3 className="mb-1 font-medium">Formuleringer du har valgt ({accepted.length})</h3>
          {accepted.length === 0 ? (
            <p className="text-muted-foreground">Ingen ennå – det er helt greit.</p>
          ) : (
            <details>
              <summary className="cursor-pointer">Se valgte formuleringer</summary>
              <ul className="mt-2 space-y-2">
                {accepted.map((i) => (
                  <li key={i.key} className="rounded-md border p-2">
                    <FileText className="mr-1 inline h-4 w-4" />
                    {i.proposal?.formulation}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        {finalized ? (
          <div className="flex flex-col gap-2">
            <p className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-4 w-4" /> Gjennomgangen er fullført.
            </p>
            <Button disabled={locked} onClick={onGenerateCv}>
              <Sparkles className="mr-1 h-4 w-4" /> Lag CV på{" "}
              {state.intake?.language === "en" ? "engelsk" : "norsk"}
            </Button>
          </div>
        ) : (
          <Button disabled={!canFinish} onClick={onFinish}>
            <Check className="mr-1 h-4 w-4" /> Fullfør gjennomgangen
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
