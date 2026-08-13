import { z } from "zod";

/**
 * Schema for an app repo's `.appstore/appstore.yml` — the single source of
 * truth this server reads from (never writes to). Secrets are referenced by
 * environment variable name only; the file itself must never contain a
 * literal password/API key.
 */
export const ssotSchema = z.object({
  app: z.object({
    bundleId: z.string(),
  }),
  release: z
    .object({
      type: z.enum(["MANUAL", "AFTER_APPROVAL", "SCHEDULED"]).optional(),
      earliestReleaseDate: z.string().optional(),
      copyright: z.string().optional(),
    })
    .optional(),
  pricing: z
    .object({
      type: z.enum(["FREE"]).optional(),
    })
    .optional(),
  metadata: z
    .object({
      supportUrl: z.string().optional(),
      privacyPolicyUrl: z.string().optional(),
      marketingUrl: z.string().optional(),
    })
    .optional(),
  availability: z
    .object({
      territories: z.array(z.string()).optional(),
    })
    .optional(),
  review: z
    .strictObject({
      signInRequired: z.boolean().optional(),
      contactFirstName: z.string().optional(),
      contactLastName: z.string().optional(),
      contactPhone: z.string().optional(),
      contactEmail: z.string().optional(),
      notes: z.string().optional(),
      usernameEnv: z.string().optional(),
      passwordEnv: z.string().optional(),
    })
    .optional(),
  ageRating: z.record(z.string(), z.union([z.string(), z.boolean()])).optional(),
  contentRights: z
    .object({
      declaration: z.enum(["DOES_NOT_USE_THIRD_PARTY_CONTENT", "USES_THIRD_PARTY_CONTENT"]).optional(),
    })
    .optional(),
});

export type SsotConfig = z.infer<typeof ssotSchema>;
