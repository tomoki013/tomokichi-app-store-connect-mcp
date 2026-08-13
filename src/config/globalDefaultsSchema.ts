import { z } from "zod";

/**
 * Schema for the user-level defaults file (see globalDefaultsLoader.ts) —
 * values that are the same across every app this developer ships, so they
 * don't need to be repeated in every app repo's `.appstore/appstore.yml`.
 * Everything here is optional: an app's own SSOT config always wins when
 * both specify a value (see config/mergeDefaults.ts).
 */
export const globalDefaultsSchema = z.object({
  versioning: z
    .object({
      initialVersion: z.string().optional(),
    })
    .optional(),
  metadata: z
    .object({
      copyright: z.string().optional(),
      supportUrl: z.string().optional(),
      privacyPolicyUrl: z.string().optional(),
      marketingUrl: z.string().optional(),
    })
    .optional(),
  review: z
    .object({
      contactFirstName: z.string().optional(),
      contactLastName: z.string().optional(),
      contactEmail: z.string().optional(),
      contactPhone: z.string().optional(),
    })
    .optional(),
  release: z
    .object({
      type: z.enum(["MANUAL", "AFTER_APPROVAL", "SCHEDULED"]).optional(),
    })
    .optional(),
});

export type GlobalDefaults = z.infer<typeof globalDefaultsSchema>;
