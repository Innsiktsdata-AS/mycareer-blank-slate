// src/components/application-package/package-workspace.tsx
import { ApplicationPackageDialog } from "./dialog";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CircleDashed,
  FileText,
  Lock,
  LockOpen,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  packageCommandSchema,
  type ApplicationPackageView,
  type PackageCommand,
} from "@/lib/application-package/contract";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";

import {
  IntakePhase as ReviewedIntakePhase,
  DocumentPhase as ReviewedDocumentPhase,
  VersionList as ReviewedVersionList,
} from "./phases";

/* ---------- Avledede typer (ingen gjetting i checks/approval) ---------- */
type View = ApplicationPackageView;
type Intake = NonNullable<View["intake"]>;
type Contact = Intake["contact"];
type Question = View["questions"][number];
type Answer = View["answers"][number];
type Disposition = Answer["disposition"];
type Doc = NonNullable<View["cv"]>;
type Block = Doc["blocks"][number];
type Coverage = NonNullable<View["matching"]>["coverage"][number];

export interface ApplicationPackageWorkspaceProps {
  state: View;
  onCommand: (command: PackageCommand) => Promise<void>;
  busy: boolean;
  initialContact: Contact;
  initialAdText?: string;
  initialLanguage?: Intake["language"];
}

const PHASES = ["Grunnlag", "Treff og spørsmål", "CV", "Vurdering", "Søknadsbrev"] as const;
const LETTER_WORD_LIMIT = 450;

/* ---------- Hjelpere ---------- */
const countWords = (t: string) => t.trim().split(/\s+/u).filter(Boolean).length;
const formatTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("nb-NO", { dateStyle: "short", timeStyle: "short" }) : null;

function send(onCommand: Props["onCommand"], cmd: Record<string, unknown>) {
  // Én kanal: kontrakten eier valideringen, serveren eier overgangene.
  return onCommand(packageCommandSchema.parse(cmd));
}
type Props = ApplicationPackageWorkspaceProps;

/* ======================================================================= */
export function ApplicationPackageWorkspace({
  state,
  onCommand,
  busy,
  initialContact,
  initialAdText,
  initialLanguage,
}: Props) {
  const [viewPhase, setViewPhase] = useState<number>(
    initialLanguage && state.intake && initialLanguage !== state.intake.language ? 0 : state.phase,
  );
  const lastServerPhase = useRef(state.phase);
  useEffect(() => {
    if (lastServerPhase.current !== state.phase) {
      setViewPhase(state.phase);
      lastServerPhase.current = state.phase;
    }
  }, [state.phase]);
  const cmd = (c: Record<string, unknown>) =>
    send(onCommand, { packageId: state.id, ...c }).catch(() => undefined);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-3 sm:p-6">
      <PackageHeader state={state} busy={busy} />
      <PhaseStepper
        general={state.purpose === "general"}
        current={state.phase}
        viewing={viewPhase}
        onSelect={setViewPhase}
      />
      {viewPhase !== 1 && (
        <RunStatus
          state={state}
          busy={busy}
          onRetry={(runId) => cmd({ command: "retryRun", runId })}
        />
      )}

      <section aria-live="polite" aria-busy={busy} className="flex flex-col gap-4">
        {viewPhase === 0 && (
          <ReviewedIntakePhase
            state={state}
            busy={busy}
            initialContact={initialContact}
            initialAdText={initialAdText}
            initialLanguage={initialLanguage}
            onCommand={onCommand}
          />
        )}
        {state.phase >= 1 && (
          <div hidden={viewPhase !== 1}>
            <ApplicationPackageDialog state={state} busy={busy} onCommand={onCommand} />
          </div>
        )}
        {viewPhase === 2 &&
          (state.cv ? (
            <ReviewedDocumentPhase doc={state.cv} state={state} busy={busy} onCommand={onCommand} />
          ) : (
            <EmptyPhase text="CV-utkastet vises her når det er klart." />
          ))}
        {viewPhase === 3 && (
          <>
            <AssessmentPhase state={state} busy={busy} cmd={cmd} />
            {state.cv && (
              <ReviewedDocumentPhase
                doc={state.cv}
                state={state}
                busy={busy}
                onCommand={onCommand}
              />
            )}
          </>
        )}
        {viewPhase === 4 && <LetterPhase state={state} busy={busy} cmd={cmd} />}
      </section>

      <ReviewedVersionList state={state} onCommand={onCommand} busy={busy} />
      <p className="text-xs text-muted-foreground">
        Ingenting sendes til arbeidsgiver herfra. Du laster ned og sender selv.
      </p>
    </div>
  );
}

/* ---------- Topp: lagring + neste handling ---------- */
function PackageHeader({ state, busy }: { state: View; busy: boolean }) {
  const saved = formatTime(state.savedAt);
  return (
    <header className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">
          {state.purpose === "general" ? "Generell CV" : "Søknadspakke"}
        </h1>
        {state.analysis && (
          <p className="text-sm text-muted-foreground">
            {state.analysis.role} · {state.analysis.company}
          </p>
        )}
      </div>
      <div className="flex flex-col items-start gap-1 sm:items-end" role="status">
        <span className="text-xs text-muted-foreground">
          {busy ? "Lagrer …" : saved ? `Lagret ${saved}` : "Ikke lagret ennå"}
        </span>
        {state.nextAction && (
          <Badge variant="secondary" className="max-w-xs whitespace-normal text-left">
            Neste: {state.nextAction}
          </Badge>
        )}
      </div>
    </header>
  );
}

function PhaseStepper({
  current,
  viewing,
  onSelect,
  general,
}: {
  general: boolean;
  current: number;
  viewing: number;
  onSelect: (n: number) => void;
}) {
  return (
    <nav aria-label="Faser">
      <ol className="flex gap-1 overflow-x-auto pb-1">
        {(general ? ["Grunnlag", "Utvalg og spørsmål", "CV", "Vurdering"] : PHASES).map(
          (label, i) => {
            const reachable = i <= current;
            return (
              <li key={label} className="shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant={i === viewing ? "default" : "ghost"}
                  disabled={!reachable}
                  aria-current={i === viewing ? "step" : undefined}
                  onClick={() => onSelect(i)}
                >
                  {i < current ? (
                    <Check className="mr-1 h-3.5 w-3.5" aria-hidden />
                  ) : (
                    <span className="mr-1 text-xs">{i + 1}.</span>
                  )}
                  {label}
                </Button>
              </li>
            );
          },
        )}
      </ol>
    </nav>
  );
}

function RunStatus({
  state,
  busy,
  onRetry,
}: {
  state: View;
  busy: boolean;
  onRetry: (id: string) => void;
}) {
  if (state.error) {
    return (
      <Alert variant="destructive" role="alert">
        <XCircle className="h-4 w-4" aria-hidden />
        <AlertTitle>Noe stoppet</AlertTitle>
        <AlertDescription className="flex flex-col gap-2">
          <span>{state.error.message}</span>
          {state.error.retryable && state.activeRun && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => onRetry(state.activeRun!.id)}
              className="self-start"
            >
              <RotateCcw className="mr-1 h-4 w-4" aria-hidden /> Prøv igjen
            </Button>
          )}
        </AlertDescription>
      </Alert>
    );
  }
  if (state.status === "running" && state.activeRun) {
    return (
      <Alert role="status">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        <AlertTitle>Arbeider: {state.activeRun.step}</AlertTitle>
        <AlertDescription>
          Du kan lukke siden. Arbeidet fortsetter, og du kan gå videre her senere.
        </AlertDescription>
      </Alert>
    );
  }
  if (state.status === "requires_input") {
    return (
      <Alert role="status">
        <CircleDashed className="h-4 w-4" aria-hidden />
        <AlertTitle>Vi trenger svar fra deg</AlertTitle>
        <AlertDescription>{state.nextAction ?? "Se gjennom fasen under."}</AlertDescription>
      </Alert>
    );
  }
  return null;
}

/* ======================= Fase 1: Grunnlag ======================= */
type Cmd = (c: Record<string, unknown>) => Promise<void>;
type PhaseProps = { state: View; busy: boolean; cmd: Cmd };

/* ================= Fase 2: Treff og spørsmål ================= */
const COVERAGE_META: Record<
  Coverage["status"],
  { label: string; tone: "default" | "secondary" | "outline" | "destructive" }
> = {
  strong: { label: "Sterkt treff", tone: "default" },
  partial: { label: "Delvis", tone: "secondary" },
  unresolved: { label: "Uavklart", tone: "outline" },
  eligibility_unconfirmed: { label: "Påkrevd – ikke bekreftet ennå", tone: "outline" },
  confirmed_unmet: { label: "Mangler", tone: "outline" },
};

const DISPOSITIONS: Record<Question["kind"], { value: Disposition; label: string }[]> = {
  motivation: [
    { value: "answered", label: "Svar" },
    { value: "unsure", label: "Usikker ennå" },
  ],
  direction: [
    { value: "answered", label: "Svar" },
    { value: "unsure", label: "Usikker" },
  ],
  unregistered_experience: [
    { value: "answered", label: "Ja, beskriv" },
    { value: "no_experience", label: "Nei, ikke erfaring" },
    { value: "unsure", label: "Usikker" },
  ],
  result: [
    { value: "answered", label: "Resultat med egne ord" },
    { value: "estimate", label: "Anslag" },
    { value: "cannot_quantify", label: "Kan ikke tallfeste" },
  ],
  qualification: [
    { value: "answered", label: "Ja, jeg har den" },
    { value: "no_experience", label: "Nei" },
    { value: "unsure", label: "Usikker" },
  ],
  condition: [
    { value: "answered", label: "Svar" },
    { value: "unsure", label: "Usikker" },
  ],
};

function MatchingPhase({ state, busy, cmd }: PhaseProps) {
  const { analysis, matching } = state;
  const reqById = useMemo(
    () => new Map((analysis?.requirements ?? []).map((r) => [r.id, r])),
    [analysis],
  );
  const factById = useMemo(() => new Map(state.facts.map((f) => [f.id, f])), [state.facts]);
  const [selected, setSelected] = useState<string[]>(state.selectedFactIds);
  const [answers, setAnswers] = useState<
    Record<string, { text: string; disposition: Disposition | null }>
  >(() =>
    Object.fromEntries(
      state.answers.map((a) => [a.key, { text: a.text, disposition: a.disposition }]),
    ),
  );
  useEffect(() => setSelected(state.selectedFactIds), [state.selectedFactIds]);

  if ((!analysis || !matching) && state.purpose !== "general")
    return <EmptyPhase text="Analysen er ikke ferdig ennå." />;
  const questions = state.questions.slice(0, 5);

  const answerValid = (q: Question) => {
    const a = answers[q.key];
    if (!a?.disposition) return !q.required;
    const needsText = a.disposition === "answered" || a.disposition === "estimate";
    return !needsText || a.text.trim().length > 0;
  };
  const allValid = questions.every(answerValid);

  const submit = () =>
    cmd({
      command: "submitAnswers",
      expectedVersion: state.version,
      selectedFactIds: selected,
      answers: questions.flatMap((q) => {
        const a = answers[q.key];
        return a?.disposition
          ? [{ key: q.key, text: a.text.trim(), disposition: a.disposition }]
          : [];
      }),
    });

  const groups = {
    strong: (matching?.coverage ?? []).filter(
      (c) => c.status === "strong" || c.status === "partial",
    ),
    open: (matching?.coverage ?? []).filter(
      (c) => c.status === "unresolved" || c.status === "eligibility_unconfirmed",
    ),
    unmet: (matching?.coverage ?? []).filter((c) => c.status === "confirmed_unmet"),
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Dette vil vi fremheve – og hvorfor</CardTitle>
          <CardDescription>
            Fjern haken for det du ikke vil ha med. Bare det du har godkjent i profilen, kan brukes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-2">
            {(
              matching?.highlights ??
              state.facts.map((f) => ({
                factId: f.id,
                reason: "Godkjent profilopplysning",
                requirementIds: [],
              }))
            ).map((h) => {
              const f = factById.get(h.factId);
              const on = selected.includes(h.factId);
              return (
                <li key={h.factId} className="rounded-md border p-3">
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4"
                      checked={on}
                      onChange={() =>
                        setSelected(
                          on ? selected.filter((x) => x !== h.factId) : [...selected, h.factId],
                        )
                      }
                    />
                    <span className="flex flex-col gap-1">
                      <span className="font-medium">{f?.content ?? "Ukjent oppføring"}</span>
                      <span className="text-sm text-muted-foreground">{h.reason}</span>
                      <span className="flex flex-wrap gap-1">
                        {h.requirementIds.map((r) => (
                          <Badge key={r} variant="outline">
                            {reqById.get(r)?.text ?? r}
                          </Badge>
                        ))}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <details className="rounded border p-3">
        <summary>Hele faktagrunnlaget og utvalget ({state.facts.length})</summary>
        <div className="mt-3 space-y-2">
          {state.facts.map((f) => (
            <label key={f.id} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={selected.includes(f.id)}
                onChange={() =>
                  setSelected(
                    selected.includes(f.id)
                      ? selected.filter((id) => id !== f.id)
                      : [...selected, f.id],
                  )
                }
              />
              <span>
                {f.content}
                <span className="block text-xs text-muted-foreground">
                  {f.documentation === "documented"
                    ? "Kildedokument tilgjengelig"
                    : "Brukerbekreftet opplysning"}
                </span>
              </span>
            </label>
          ))}
        </div>
      </details>
      {state.research && <p className="text-sm text-muted-foreground">{state.research.summary}</p>}
      <details className="rounded border p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Hele faktagrunnlaget ({state.facts.length})
        </summary>
        <p className="my-2 text-xs text-muted-foreground">
          Velg hva som kan brukes. Godkjent av deg betyr ikke nødvendigvis dokumentert av andre.
        </p>
        {state.facts.map((f) => (
          <label key={f.id} className="my-2 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={selected.includes(f.id)}
              onChange={() =>
                setSelected(
                  selected.includes(f.id)
                    ? selected.filter((id) => id !== f.id)
                    : [...selected, f.id],
                )
              }
            />
            <span>
              {f.content}
              <span className="block text-xs text-muted-foreground">
                {f.documentation === "documented"
                  ? "Kilde koblet til opplysningen"
                  : f.documentation === "unavailable"
                    ? "Kilden er ikke lenger tilgjengelig"
                    : "Egenopplysning uten dokumentkobling"}
              </span>
            </span>
          </label>
        ))}
      </details>
      {state.research?.status === "limited" && (
        <p className="text-sm text-muted-foreground">{state.research.summary}</p>
      )}
      <Card>
        <CardHeader>
          <CardTitle>{state.purpose === "general" ? "Utvalget ditt" : "Krav i annonsen"}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <CoverageList title="Treff" items={groups.strong} reqById={reqById} />
          <CoverageList
            title="Ikke avklart ennå"
            items={groups.open}
            reqById={reqById}
            note="Svar på spørsmålene under. Påkrevd autorisasjon nevnes ikke i CV-en før du har bekreftet at du har den."
          />
          <CoverageList
            title="Mangler – du har bekreftet det"
            items={groups.unmet}
            reqById={reqById}
            note="Disse står ikke i CV-en. De tas opp i vurderingen, så du kan bestemme hva du vil gjøre."
          />
        </CardContent>
      </Card>

      {questions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Noen få spørsmål ({questions.length})</CardTitle>
            <CardDescription>
              Svarene dine blir forslag til nye opplysninger. Ingenting legges i profilen før du har
              bekreftet det.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            {questions.map((q, idx) => (
              <QuestionField
                key={q.key}
                q={q}
                n={idx + 1}
                value={answers[q.key]}
                onChange={(v) => setAnswers({ ...answers, [q.key]: v })}
                invalid={!answerValid(q)}
              />
            ))}
          </CardContent>
        </Card>
      )}

      <div className="flex justify-end">
        <Button disabled={busy || state.status === "running" || !allValid} onClick={submit}>
          Lagre svar og valg
        </Button>
      </div>

      <FactChangesCard state={state} busy={busy} cmd={cmd} />
    </>
  );
}

function CoverageList({
  title,
  items,
  reqById,
  note,
}: {
  title: string;
  items: Coverage[];
  reqById: Map<string, NonNullable<View["analysis"]>["requirements"][number]>;
  note?: string;
}) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      {note && <p className="mb-2 text-xs text-muted-foreground">{note}</p>}
      <ul className="flex flex-col gap-2">
        {items.map((c) => {
          const r = reqById.get(c.requirementId);
          const m = COVERAGE_META[c.status];
          return (
            <li
              key={c.requirementId}
              className="flex flex-col gap-1 rounded-md border p-2 sm:flex-row sm:items-start sm:justify-between"
            >
              <span className="text-sm">
                {r?.text ?? c.requirementId}
                {r?.importance === "must" && (
                  <span className="ml-1 text-xs text-muted-foreground">(må-krav)</span>
                )}
                <span className="block text-xs text-muted-foreground">{c.reason}</span>
              </span>
              <Badge variant={m.tone} className="shrink-0">
                {m.label}
              </Badge>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function QuestionField({
  q,
  n,
  value,
  onChange,
  invalid,
}: {
  q: Question;
  n: number;
  invalid: boolean;
  value: { text: string; disposition: Disposition | null } | undefined;
  onChange: (v: { text: string; disposition: Disposition | null }) => void;
}) {
  const v = value ?? { text: "", disposition: null };
  const opts = DISPOSITIONS[q.kind];
  const showText =
    v.disposition === "answered" ||
    v.disposition === "estimate" ||
    v.disposition === "cannot_quantify";
  const base = `q-${q.key}`;
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={`${base}-why`}>
      <legend className="font-medium">
        {n}. {q.text}
        {q.required && <span className="text-destructive"> *</span>}
      </legend>
      <p id={`${base}-why`} className="text-xs text-muted-foreground">
        Hvorfor vi spør: {q.why}
      </p>
      <RadioGroup
        value={v.disposition ?? ""}
        onValueChange={(d) => onChange({ ...v, disposition: d as Disposition })}
        className="flex flex-wrap gap-3"
      >
        {opts.map((o) => (
          <RadioOpt key={o.value} id={`${base}-${o.value}`} value={o.value} label={o.label} />
        ))}
      </RadioGroup>
      {showText && (
        <Textarea
          aria-label={`Svar på spørsmål ${n}`}
          rows={3}
          value={v.text}
          onChange={(e) => onChange({ ...v, text: e.target.value })}
          placeholder={
            v.disposition === "estimate"
              ? "Skriv anslaget og hva det bygger på"
              : "Med dine egne ord"
          }
        />
      )}
      {invalid && (
        <p className="text-xs text-destructive" role="alert">
          Velg et svar{showText ? " og skriv noen ord" : ""}.
        </p>
      )}
    </fieldset>
  );
}

function FactChangesCard({ state, busy, cmd }: PhaseProps) {
  const pending = state.factChanges.filter((c) => c.status === "pending");
  const [choice, setChoice] = useState<Record<string, boolean | undefined>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  if (state.answers.length === 0) return null;
  const allChosen = pending.every(
    (c) =>
      choice[c.key] !== undefined &&
      (!choice[c.key] ||
        !c.parentFactKey ||
        choice[c.parentFactKey] === true ||
        state.factChanges.some((p) => p.key === c.parentFactKey && p.status === "confirmed")),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Nye opplysninger fra svarene dine</CardTitle>
        <CardDescription>
          Velg for hver av dem. De merkes som oppgitt av deg selv, ikke som bekreftet av andre.
          Ingenting er valgt på forhånd.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-3">
          {state.factChanges.map((c) => (
            <li key={c.key} className="rounded-md border p-3">
              <p className="font-medium">{c.content}</p>
              {c.status === "pending" && (
                <>
                  <Label htmlFor={`edit-${c.key}`}>Korriger opplysningen før du bekrefter</Label>
                  <Textarea
                    id={`edit-${c.key}`}
                    value={edits[c.key] ?? c.content}
                    onChange={(e) => setEdits({ ...edits, [c.key]: e.target.value })}
                  />
                  {c.parentFactKey && (
                    <p className="text-xs text-muted-foreground">
                      Bygger på en annen ny opplysning. Bekreft også denne, eller utelat begge.
                    </p>
                  )}
                </>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                Fra svaret ditt: «{c.sourceQuote}»
              </p>
              <div className="mt-1 flex flex-wrap gap-1">
                <Badge variant="outline">Egenopplysning</Badge>
                {c.isEstimate && <Badge variant="secondary">Anslag</Badge>}
                {c.eventStart && (
                  <Badge variant="outline">
                    {c.eventStart}
                    {c.eventEnd ? `–${c.eventEnd}` : ""}
                  </Badge>
                )}
              </div>
              {c.status === "pending" ? (
                <RadioGroup
                  className="mt-2 flex gap-4"
                  value={choice[c.key] === undefined ? "" : choice[c.key] ? "yes" : "no"}
                  onValueChange={(v) => setChoice({ ...choice, [c.key]: v === "yes" })}
                  aria-label={`Valg for ${c.content}`}
                >
                  <RadioOpt id={`fc-${c.key}-y`} value="yes" label="Stemmer – legg til" />
                  <RadioOpt id={`fc-${c.key}-n`} value="no" label="Utelat" />
                </RadioGroup>
              ) : (
                <Badge className="mt-2" variant={c.status === "confirmed" ? "default" : "outline"}>
                  {c.status === "confirmed" ? "Lagt til" : "Utelatt"}
                </Badge>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
      <CardFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        {pending.length > 0 && (
          <Button
            variant="outline"
            disabled={busy || !allChosen}
            onClick={() =>
              cmd({
                command: "confirmFactChanges",
                expectedVersion: state.version,
                changes: pending.map((c) => ({
                  key: c.key,
                  confirm: choice[c.key] === true,
                  ...(edits[c.key] !== undefined
                    ? {
                        edited: {
                          key: c.key,
                          answerKey: c.answerKey,
                          atomType: c.atomType,
                          content: edits[c.key],
                          sourceQuote: c.sourceQuote,
                          parentId: c.parentId,
                          parentFactKey: c.parentFactKey,
                          eventStart: c.eventStart,
                          eventEnd: c.eventEnd,
                          eventPrecision: c.eventPrecision,
                          structuredData: c.structuredData,
                          isEstimate: c.isEstimate,
                        },
                      }
                    : {}),
                })),
              })
            }
          >
            Lagre valgene
          </Button>
        )}
        <Button
          disabled={busy || pending.length > 0 || state.status === "running"}
          onClick={() => cmd({ command: "generateCv", expectedVersion: state.version })}
        >
          Lag CV-utkast
        </Button>
      </CardFooter>
    </Card>
  );
}

/* ================= Fase 3 og 5: dokumentredigering ================= */
const SECTION_LABEL: Record<Block["section"], string> = {
  headline: "Tittel",
  summary: "Sammendrag",
  skills: "Kompetanse",
  experience: "Erfaring",
  education: "Utdanning",
  certifications: "Sertifiseringer",
  languages: "Språk",
  earlier: "Tidligere",
  letter: "Brev",
};

function AssessmentPhase({ state, busy, cmd }: PhaseProps) {
  const a = state.cv?.assessment;
  const [practice, setPractice] = useState(false);
  if (!a) return <EmptyPhase text="Vurderingen er ikke laget ennå. Be om den fra CV-steget." />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>CV-utkastet er klart for gjennomgang</CardTitle>
        <CardDescription>
          Les og rediger CV-teksten nedenfor. Når CV-en er godkjent, kan du lage søknadsbrevet.
          Forbedringsforslagene er valgfrie og krever ingen ny godkjenning av profilopplysningene
          dine.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <a className="text-sm underline" href={`#doc-${state.cv!.documentId}`}>
          Gå til CV-teksten
        </a>
        <details className="rounded-md border p-3">
          <summary className="cursor-pointer font-medium">
            Se vurdering og valgfrie forbedringsforslag
          </summary>
          <div className="mt-3 flex flex-col gap-4">
            <p>{a.fit}</p>
            <ListBlock title="Dette kan styrkes" items={a.strengthen} />
            <ListBlock title="Det som skiller deg ut" items={a.differentiation} />
            <ListBlock title="Mulige avklaringer" items={a.gaps} />
            <ListBlock title="Punkter å være forberedt på" items={a.risks} />
            <ListBlock title="Spørsmål som kan gjøre CV-en bedre" items={a.improvementQuestions} />
            <div>
              <Button
                variant="outline"
                size="sm"
                aria-expanded={practice}
                onClick={() => setPractice(!practice)}
              >
                {practice ? "Skjul intervjutrening" : "Vis intervjutrening (valgfritt)"}
              </Button>
              {practice && (
                <ListBlock title="Mulige intervjuspørsmål" items={a.interviewQuestions} />
              )}
            </div>
          </div>
        </details>
      </CardContent>
      <CardFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button
          variant="outline"
          disabled={busy || !state.cv?.approved}
          onClick={() => cmd({ command: "finishCvOnly", expectedVersion: state.version })}
        >
          Ferdig, bare CV
        </Button>
        {state.purpose !== "general" && (
          <Button
            disabled={busy || !state.cv?.approved}
            onClick={() => cmd({ command: "generateLetter", expectedVersion: state.version })}
          >
            Lag søknadsbrev
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}

/* ======================= Fase 5: Brev ======================= */
function LetterPhase(props: PhaseProps) {
  if (!props.state.letter) {
    return (
      <EmptyPhase text="Søknadsbrev er valgfritt. Du kan også avslutte med bare CV.">
        <Button
          disabled={props.busy}
          onClick={() =>
            props.cmd({ command: "generateLetter", expectedVersion: props.state.version })
          }
        >
          Lag søknadsbrev
        </Button>
      </EmptyPhase>
    );
  }
  return (
    <>
      <ReviewedDocumentPhase
        state={props.state}
        doc={props.state.letter}
        busy={props.busy}
        onCommand={(command) => props.cmd(command)}
      />
      {props.state.letter.assessment && (
        <ListBlock
          title="Vurdering"
          items={[props.state.letter.assessment.fit, ...props.state.letter.assessment.risks]}
        />
      )}
    </>
  );
}

/* ======================= Versjoner ======================= */
/* ======================= Små byggeklosser ======================= */
function RadioOpt({ id, value, label }: { id: string; value: string; label: string }) {
  return (
    <div className="flex min-h-11 items-center gap-2">
      <RadioGroupItem id={id} value={value} />
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
    </div>
  );
}

function Field({
  id,
  label,
  error,
  ...rest
}: { id: string; label: string; error?: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-err` : undefined}
        {...rest}
      />
      {error && (
        <p id={`${id}-err`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function ListBlock({ title, items, icon }: { title: string; items: string[]; icon?: boolean }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      <ul className="flex flex-col gap-1 text-sm">
        {items.map((t, i) => (
          <li key={i} className="flex gap-2">
            {icon && (
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden
              />
            )}
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function EmptyPhase({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-start gap-3 py-6 text-sm text-muted-foreground">
        {text}
        {children}
      </CardContent>
    </Card>
  );
}
