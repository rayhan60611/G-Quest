// Reviewed build decision only. Independent of research collection and model release.
// No caller, stored preference or environment variable supplies an approval.
export type InferenceApproval = Readonly<{
  purpose: string;
  origin: string;
  fields: readonly string[];
  objective: string;
  schema: string;
  features: string;
  model: string;
  noticeVersion: string;
  validFrom: number; // UTC epoch milliseconds, inclusive
  expires: number;   // exclusive
  revoked: boolean;
}>;

export function reviewedInference(): InferenceApproval | null {
  return null;
}
