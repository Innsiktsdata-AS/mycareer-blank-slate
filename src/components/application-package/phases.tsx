// src/components/application-package/phases.tsx
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, Loader2, Lock, LockOpen, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { characterCount } from "@/lib/cover-letter-input";
import { suggestedDocumentLanguage } from "@/lib/application-package/document-language";
import {
  intakeSchema,
  packageCommandSchema,
  type ApplicationPackageView,
  type PackageBlock,
  type PackageCommand,
  type PackageDocumentVersion,
  type PackageIntake,
} from "@/lib/application-package/contract";

type Contact = NonNullable<ApplicationPackageView["intake"]>["contact"];
type LinkedinChoice = PackageIntake["linkedin"]["choice"];

/** Felles utgang: alle kommandoer parses mot kontrakten før onCommand. */
function useCommandSender(onCommand: (command: PackageCommand) => Promise<void>) {
  const [error, setError] = useState<string | null>(null);
  const send = async (raw: unknown): Promise<boolean> => {
    const parsed = packageCommandSchema.safeParse(raw);
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Handlingen hadde ugyldige data og ble ikke sendt.",
      );
      return false;
    }
    setError(null);
    try {
      await onCommand(parsed.data);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Handlingen kunne ikke fullføres.");
      return false;
    }
  };
  return { send, error };
}

function CommandError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <Alert variant="destructive" role="alert">
      <AlertTriangle className="h-4 w-4" />
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );
}

/* =========================== Fase 1: Grunnlag =========================== */

const AD_MIN = 50;
const AD_MAX = 10_000;

export function IntakePhase({
  state,
  onCommand,
  busy,
  initialContact,
  initialAdText,
  initialLanguage,
}: {
  state: ApplicationPackageView;
  onCommand: (command: PackageCommand) => Promise<void>;
  busy: boolean;
  initialContact: Contact;
  initialAdText?: string;
  initialLanguage?: PackageIntake["language"];
}) {
  const saved = state.intake;
  const { send, error } = useCommandSender(onCommand);

  const [goal, setGoal] = useState(saved?.goal ?? "");
  const [adText, setAdText] = useState(saved?.adText ?? initialAdText ?? "");
  const adTouched = useRef(false);
  useEffect(() => {
    if (!saved && !adTouched.current && initialAdText) setAdText(initialAdText);
  }, [initialAdText, saved]);
  const [sourceUrl, setSourceUrl] = useState(saved?.sourceUrl ?? "");
  const [language, setLanguage] = useState<PackageIntake["language"]>(
    initialLanguage ?? saved?.language ?? "no",
  );
  const [languageSource, setLanguageSource] = useState<"suggested" | "user">(
    initialLanguage ? "user" : (saved?.languageSource ?? "suggested"),
  );
  const recommendedLanguage = suggestedDocumentLanguage(adText);
  useEffect(() => {
    if (languageSource !== "user" && recommendedLanguage) setLanguage(recommendedLanguage);
  }, [languageSource, recommendedLanguage]);
  // Tomt med mindre lagret svar finnes – krever aktivt valg.
  const [liChoice, setLiChoice] = useState<LinkedinChoice | null>(saved?.linkedin.choice ?? null);
  const [liUrl, setLiUrl] = useState(
    saved?.linkedin.choice === "provided" ? saved.linkedin.url : "",
  );
  const [contact, setContact] = useState<Contact>(saved?.contact ?? initialContact);
  const [processingConfirmed, setProcessingConfirmed] = useState(
    saved?.processingConfirmed === true,
  );

  const total = characterCount(adText);
  const trimmed = characterCount(adText.trim());
  const tooLong = total > AD_MAX;
  const tooShort = trimmed < AD_MIN;

  const linkedin: PackageIntake["linkedin"] | null =
    liChoice === "provided"
      ? { choice: "provided", url: liUrl.trim() }
      : liChoice === "none"
        ? { choice: "none", url: null }
        : liChoice === "withheld"
          ? { choice: "withheld", url: null }
          : null;

  const candidate = {
    purpose: state.purpose,
    goal: state.purpose === "general" ? goal : null,
    adText: state.purpose === "general" ? "" : adText,
    sourceUrl: sourceUrl.trim() || null,
    language,
    languageSource,
    linkedin,
    // capabilities.photo=false: aldri sende bilde-ID i denne versjonen.
    photoDocumentId: state.capabilities.photo ? (saved?.photoDocumentId ?? null) : null,
    contact: {
      name: contact.name,
      email: contact.email?.trim() || null,
      phone: contact.phone?.trim() || null,
      location: contact.location?.trim() || null,
    },
    processingConfirmed,
  };
  const check = intakeSchema.safeParse(candidate);
  const problems = check.success
    ? []
    : check.error.issues.map((i) => {
        if (i.path[0] === "linkedin" && i.path[1] === "url")
          return "Oppgi en gyldig LinkedIn-adresse som starter med https://.";
        if (i.path[0] === "linkedin")
          return "Velg hvordan LinkedIn-adressen skal vises i dokumentet.";
        if (i.path[0] === "processingConfirmed")
          return "Bekreft at annonsen og profilen kan brukes til å lage dokumentene.";
        if (i.path[0] === "contact")
          return i.path[1] === "email"
            ? "Kontroller at e-postadressen er gyldig."
            : "Kontroller kontaktopplysningene dine.";
        return i.message;
      });
  const canSave = !busy && check.success;

  const save = (startAnalysis: boolean) =>
    send({
      command: "saveIntake",
      packageId: state.id,
      expectedVersion: state.version,
      intake: candidate,
      startAnalysis,
    });

  return (
    <section aria-labelledby="intake-h" className="space-y-6">
      <h2 id="intake-h" className="text-lg font-semibold">
        Grunnlag
      </h2>
      <div className="rounded-lg border bg-muted/30 p-4 text-sm">
        <p className="font-medium">Slik lager vi dokumentene sammen</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>
            {state.purpose === "general"
              ? "Beskriv retningen din. Vi bruker de godkjente opplysningene i karriereprofilen."
              : "Legg inn annonsen. Vi finner hvilke godkjente erfaringer, resultater og kvalifikasjoner som passer."}
          </li>
          <li>
            Velg grunnlaget og svar på noen få spørsmål. Nye fakta blir først lagret når du
            bekrefter dem.
          </li>
          <li>
            Vi lager og kontrollerer utkastet. Du kan redigere, se belegg og godkjenne versjonen før
            Word-nedlasting.
          </li>
        </ol>
      </div>
      <CommandError error={error} />

      {state.purpose === "general" ? (
        <div className="space-y-2">
          <Label htmlFor="cv-goal">Hvilke roller og styrker skal CV-en vise?</Label>
          <Textarea
            id="cv-goal"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="For eksempel prosjektledelse med vekt på kundesamarbeid"
          />
          <p className="text-sm text-muted-foreground">
            Generell CV bruker karriereprofilen din. Du trenger ingen stillingsannonse.
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-1">
            <Label htmlFor="src-url">Lenke til annonsen (valgfritt)</Label>
            <Input
              id="src-url"
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="ad-text">Annonsetekst</Label>
            <Textarea
              id="ad-text"
              rows={10}
              value={adText}
              onChange={(e) => {
                adTouched.current = true;
                setAdText(e.target.value);
              }}
              aria-describedby="ad-count"
              aria-invalid={tooLong || undefined}
            />
            <p
              id="ad-count"
              aria-live={tooLong ? "polite" : "off"}
              className={tooLong ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
            >
              {total.toLocaleString("nb-NO")} / {AD_MAX.toLocaleString("nb-NO")} tegn
            </p>
            {tooLong && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  Teksten er {(total - AD_MAX).toLocaleString("nb-NO")} tegn over grensen. Kort den
                  ned før du lagrer. Ingenting kuttes automatisk.
                </AlertDescription>
              </Alert>
            )}
            {tooShort && trimmed > 0 && (
              <p className="text-sm text-muted-foreground">
                Bruk minst {AD_MIN} tegn fra annonsen.
              </p>
            )}
          </div>
        </>
      )}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Språk på dokumentet</legend>
        <p className="text-xs text-muted-foreground">
          {recommendedLanguage
            ? `Anbefalt: ${recommendedLanguage === "en" ? "Engelsk" : "Norsk"}, basert på annonsens språk. `
            : ""}
          Du kan velge norsk eller engelsk. Veiledningen fortsetter på norsk.
        </p>
        <RadioGroup
          value={language}
          onValueChange={(v) => {
            setLanguage(v === "en" ? "en" : "no");
            setLanguageSource("user");
          }}
        >
          <div className="flex items-center gap-2">
            <RadioGroupItem id="lang-no" value="no" />
            <Label htmlFor="lang-no">Norsk</Label>
          </div>
          <div className="flex items-center gap-2">
            <RadioGroupItem id="lang-en" value="en" />
            <Label htmlFor="lang-en">Engelsk</Label>
          </div>
        </RadioGroup>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">LinkedIn i dokumentet</legend>
        <p className="text-xs text-muted-foreground">
          Lenken kan vises i CV-en. Denne handlingen henter ikke inn LinkedIn-profilen din.
        </p>
        <RadioGroup
          value={liChoice ?? ""}
          onValueChange={(v) =>
            setLiChoice(v === "provided" || v === "none" || v === "withheld" ? v : null)
          }
        >
          <div className="flex items-center gap-2">
            <RadioGroupItem id="li-p" value="provided" />
            <Label htmlFor="li-p">Ta med LinkedIn-profilen min</Label>
          </div>
          <div className="flex items-center gap-2">
            <RadioGroupItem id="li-n" value="none" />
            <Label htmlFor="li-n">Jeg har ingen LinkedIn-profil</Label>
          </div>
          <div className="flex items-center gap-2">
            <RadioGroupItem id="li-w" value="withheld" />
            <Label htmlFor="li-w">Ikke ta den med</Label>
          </div>
        </RadioGroup>
        {liChoice === null && (
          <p className="text-sm text-muted-foreground">Velg ett av alternativene.</p>
        )}
        {liChoice === "provided" && (
          <div className="space-y-1">
            <Label htmlFor="li-url">LinkedIn-adresse</Label>
            <Input
              id="li-url"
              type="url"
              placeholder="https://www.linkedin.com/in/…"
              value={liUrl}
              onChange={(e) => setLiUrl(e.target.value)}
            />
          </div>
        )}
      </fieldset>

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Kontaktinformasjon</legend>
        <div className="space-y-1">
          <Label htmlFor="c-name">Navn</Label>
          <Input
            id="c-name"
            value={contact.name}
            onChange={(e) => setContact({ ...contact, name: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="c-email">E-post</Label>
          <Input
            id="c-email"
            type="email"
            value={contact.email ?? ""}
            onChange={(e) => setContact({ ...contact, email: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="c-phone">Telefon</Label>
          <Input
            id="c-phone"
            value={contact.phone ?? ""}
            onChange={(e) => setContact({ ...contact, phone: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="c-loc">Sted</Label>
          <Input
            id="c-loc"
            value={contact.location ?? ""}
            onChange={(e) => setContact({ ...contact, location: e.target.value })}
          />
        </div>
      </fieldset>

      <p className="text-sm text-muted-foreground">Bilde er ikke tilgjengelig i denne versjonen.</p>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={processingConfirmed}
          onChange={(e) => setProcessingConfirmed(e.target.checked)}
        />
        Jeg godtar at annonsen og profilen min behandles for å lage denne søknaden.
      </label>

      {problems.length > 0 && (
        <ul className="list-disc pl-5 text-sm text-muted-foreground" aria-live="polite">
          {[...new Set(problems)].map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <Button disabled={!canSave} onClick={() => save(true)}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Lagre og analyser
        </Button>
        <Button variant="outline" disabled={!canSave} onClick={() => save(false)}>
          Lagre uten analyse
        </Button>
      </div>
    </section>
  );
}

/* ================= Fase 3–5: CV / Vurdering / Søknadsbrev ================= */

export function DocumentPhase({
  state,
  doc,
  onCommand,
  busy,
}: {
  state: ApplicationPackageView;
  doc: PackageDocumentVersion;
  onCommand: (command: PackageCommand) => Promise<void>;
  busy: boolean;
}) {
  const { send, error } = useCommandSender(onCommand);
  const title = doc.kind === "cv" ? "CV" : "Søknadsbrev";
  const blocking = doc.issues.filter((i) => i.blocking);
  const general = doc.issues.filter((i) => !i.blockId && i.code !== "review_required");
  const usedFactIds = [...new Set(doc.blocks.flatMap((block) => block.factIds))];
  const approveReason = doc.approved
    ? null
    : !doc.assessed
      ? "Vi fullfører kontroll og vurdering av utkastet før du kan godkjenne det."
      : blocking.length > 0
        ? `${blocking.length} ${blocking.length === 1 ? "feil" : "feil"} må rettes før godkjenning.`
        : null;

  const ref = { packageId: state.id, documentId: doc.documentId, contentHash: doc.contentHash };

  return (
    <section aria-labelledby={`doc-${doc.documentId}`} className="space-y-4">
      <header className="flex flex-wrap items-center gap-2">
        <h2 id={`doc-${doc.documentId}`} className="text-lg font-semibold">
          {title}
        </h2>
        <Badge variant="outline">Versjon {doc.version}</Badge>
        {doc.approved && (
          <Badge>
            <CheckCircle2 className="mr-1 h-3 w-3" />
            Godkjent av deg
          </Badge>
        )}
        {!doc.assessed && <Badge variant="outline">{busy ? "Kontroll pågår" : "Utkast"}</Badge>}
      </header>
      <CommandError error={error} />
      <div className="rounded-md border bg-muted/30 p-3 text-sm">
        <p>
          Utkastet bygger på profilopplysninger du allerede har godkjent. Vi kontrollerer at teksten
          gjengir dem riktig og følger kravene til dokumentet.
        </p>
        <p className="mt-1">
          {busy
            ? "Du kan lese utkastet mens behandlingen pågår. Redigering blir tilgjengelig når arbeidet er ferdig."
            : "Du kan redigere teksten direkte i feltene nedenfor. Lagrede endringer gir en ny dokumentversjon."}
        </p>
      </div>

      {doc.blocks.map((b) => (
        <BlockEditor
          key={`${doc.contentHash}:${b.id}`}
          block={b}
          issues={doc.issues.filter((i) => i.blockId === b.id)}
          busy={busy}
          onUpdate={(block) => send({ command: "updateBlock", ...ref, block })}
        />
      ))}

      {general.map((i) => (
        <IssueLine key={`${i.code}:${i.message}`} issue={i} />
      ))}

      <details className="rounded border p-3">
        <summary>Se allerede godkjent profilgrunnlag ({usedFactIds.length})</summary>
        <p className="my-2 text-sm text-muted-foreground">
          Denne listen er til orientering. Du trenger ikke godkjenne opplysningene på nytt.
        </p>
        <Link
          to="/karriere/erfaring"
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm underline"
        >
          Rediger profilgrunnlaget i en egen fane
        </Link>
        <p className="my-2 text-xs text-muted-foreground">
          Profilendringer tas med når du lager et nytt utkast. Denne dokumentversjonen beholdes.
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {usedFactIds.map((id) => (
            <li key={id}>
              {state.facts.find((f) => f.id === id)?.content ??
                "Opplysning fra denne versjonens lagrede grunnlag"}
            </li>
          ))}
        </ul>
      </details>
      <div className="flex flex-wrap items-center gap-2">
        {!busy && !doc.assessed && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => send({ command: "reviewClaims", ...ref })}
          >
            <ShieldAlert className="mr-2 h-4 w-4" />
            Kontroller utkastet
          </Button>
        )}
        {!busy && !doc.assessed && (
          <Button
            variant="outline"
            disabled={busy || blocking.length > 0}
            onClick={() => send({ command: "getAssessment", ...ref })}
          >
            Få vurdering
          </Button>
        )}
        <Button
          disabled={busy || approveReason !== null || doc.approved}
          aria-describedby={`ar-${doc.documentId}`}
          onClick={() =>
            send({ command: "approveDocumentVersion", ...ref, revision: doc.revision })
          }
        >
          Godkjenn denne versjonen
        </Button>
        {approveReason && (
          <span id={`ar-${doc.documentId}`} className="text-sm text-muted-foreground">
            {approveReason}
          </span>
        )}
      </div>
    </section>
  );
}

function BlockEditor({
  block,
  issues,
  busy,
  onUpdate,
}: {
  block: PackageBlock;
  issues: PackageDocumentVersion["issues"];
  busy: boolean;
  onUpdate: (block: PackageBlock) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(block.text);
  const changed = draft !== block.text;
  const len = characterCount(draft.trim());
  const invalid = len < 1 || characterCount(draft) > 5000;

  return (
    <div className="space-y-1 rounded-md border p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs uppercase text-muted-foreground">
          {
            {
              headline: "Tittel",
              summary: "Profil",
              skills: "Kompetanse",
              experience: "Erfaring",
              education: "Utdanning",
              certifications: "Sertifiseringer",
              languages: "Språk",
              earlier: "Tidligere",
              letter: "Brev",
            }[block.section]
          }
        </span>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy || changed}
          aria-pressed={block.locked}
          title={changed ? "Lagre eller angre endringen først" : undefined}
          onClick={() => onUpdate({ ...block, locked: !block.locked })}
        >
          {block.locked ? (
            <>
              <Lock className="mr-1 h-3 w-3" />
              Låst
            </>
          ) : (
            <>
              <LockOpen className="mr-1 h-3 w-3" />
              Lås
            </>
          )}
        </Button>
      </div>
      <Textarea
        aria-label={`Tekst, ${block.section}`}
        rows={Math.min(12, Math.max(2, Math.ceil(draft.length / 90)))}
        value={draft}
        readOnly={block.locked || busy}
        onChange={(e) => setDraft(e.target.value)}
      />
      {block.locked && (
        <p className="text-xs text-muted-foreground">
          Låst blokk beholdes uendret når dokumentet lages på nytt. Lås opp for å redigere.
        </p>
      )}
      {issues.map((i) => (
        <IssueLine key={`${i.code}:${i.message}`} issue={i} />
      ))}
      {changed && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={busy || invalid}
            onClick={() => onUpdate({ ...block, text: draft })}
          >
            Lagre som ny versjon
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setDraft(block.text)}>
            Angre
          </Button>
          <span className="text-xs text-muted-foreground">
            Lagring gir en ny versjon som må kontrolleres og godkjennes på nytt.
          </span>
        </div>
      )}
    </div>
  );
}

function IssueLine({ issue }: { issue: PackageDocumentVersion["issues"][number] }) {
  return (
    <p className={issue.blocking ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
      <AlertTriangle className="mr-1 inline h-3 w-3" />
      {issue.blocking ? "Må rettes: " : "Merknad: "}
      {issue.message}
    </p>
  );
}

/* =============================== Versjoner =============================== */

export function VersionList({
  state,
  onCommand,
  busy,
}: {
  state: ApplicationPackageView;
  onCommand: (command: PackageCommand) => Promise<void>;
  busy: boolean;
}) {
  const { send, error } = useCommandSender(onCommand);
  const currentHashes = new Set([state.cv?.contentHash, state.letter?.contentHash].filter(Boolean));
  const sorted = useMemo(
    () =>
      [...state.versions].sort((a, b) =>
        a.kind === b.kind ? b.version - a.version : a.kind === "cv" ? -1 : 1,
      ),
    [state.versions],
  );
  if (sorted.length === 0) return null;

  return (
    <section aria-labelledby="versions-h" className="space-y-2">
      <h3 id="versions-h" className="text-base font-semibold">
        Versjoner
      </h3>
      <CommandError error={error} />
      <ul className="space-y-1 text-sm">
        {sorted.map((v) => (
          <li
            key={`${v.documentId}:${v.contentHash}`}
            className="flex flex-wrap items-center gap-2"
          >
            <span>
              {v.kind === "cv" ? "CV" : "Søknadsbrev"} – versjon {v.version}
            </span>
            <span className="text-muted-foreground">
              {new Date(v.createdAt).toLocaleString("nb-NO")}
            </span>
            {currentHashes.has(v.contentHash) && <Badge variant="outline">Gjeldende</Badge>}
            {v.approved && <Badge variant="secondary">Godkjent</Badge>}
            {v.approved && state.capabilities.docx && (
              <Button
                size="sm"
                variant="link"
                disabled={busy}
                onClick={() =>
                  send({
                    command: "requestExport",
                    packageId: state.id,
                    documentId: v.documentId,
                    contentHash: v.contentHash,
                    withoutPhoto: true,
                  })
                }
              >
                Be om Word-fil
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
