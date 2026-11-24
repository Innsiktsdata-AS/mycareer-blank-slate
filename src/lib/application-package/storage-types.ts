import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AdAnalysis,
  PackageMatching,
  PackageQuestion,
  PackageAnswer,
  PackageFactChange,
  PackageResearch,
  PackageAssessment,
  PackageIssue,
  PackageIntake,
  ApplicationPackageView,
  PackageBlock,
  PackageDialog,
} from "./contract";
/** Database adapter types until the production schema is migrated and generated types refreshed. */
export type PackageDb = SupabaseClient;
export type StoredFactChange = PackageFactChange & {
  status: "pending" | "confirmed" | "excluded";
  atomId?: string;
};
export type PackageWorkflow = {
  dialog?: PackageDialog;
  dialogMatchingHash?: string | null;
  analysis?: AdAnalysis;
  matching?: PackageMatching;
  previousMatching?: PackageMatching;
  questions?: PackageQuestion[];
  answers?: PackageAnswer[];
  selectedFactIds?: string[];
  confirmedFactIds?: string[];
  factChanges?: StoredFactChange[];
  cvDocumentId?: string | null;
  letterDocumentId?: string | null;
  assessment?: PackageAssessment | null;
  research?: PackageResearch;
};
export type PackageRow = {
  id: string;
  user_id: string;
  application_id: string | null;
  purpose: "general" | "tailored";
  current_revision: number;
  version: number;
  phase: number;
  status: ApplicationPackageView["status"];
  next_action: string;
  intake: PackageIntake | null;
  workflow: PackageWorkflow;
  updated_at: string;
  spent_usd: number;
  reserved_usd: number;
  model_calls: number;
};
export type ArtifactRow = {
  document_id: string | null;
  revision: number;
  kind: "cv" | "letter";
  content_hash: string;
  metadata: {
    version: number;
    issues?: PackageIssue[];
    assessed?: boolean;
    assessment?: PackageAssessment;
    contentNonce?: string;
  };
  approved_at: string | null;
  created_at: string;
};
export type StoredBlock = {
  block_id: string;
  section: PackageBlock["section"];
  text: string;
  supporting_atom_ids: string[];
  package_requirement_ids: string[];
  user_locked: boolean;
};
export type RunStatusRow = {
  id: string;
  step: string;
  status: string;
  error_code: string | null;
  attempt: number;
};
