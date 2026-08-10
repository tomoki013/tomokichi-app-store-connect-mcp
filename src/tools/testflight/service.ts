import { asc } from "../../asc/client.js";
import { resolveApp } from "../../utils/resolveApp.js";
import { ascBuildGet } from "../builds/service.js";
import { AppStoreConnectError } from "../../asc/errors.js";
import type {
  AppleBetaBuildLocalizationAttributes,
  AppleBetaGroupAttributes,
  AppleBetaTesterAttributes,
  AppleListResponse,
  AppleResource,
  BetaBuildLocalizationSummary,
  BetaGroupSummary,
  BetaTesterSummary,
} from "../../asc/types.js";

function toGroupSummary(resource: AppleResource<AppleBetaGroupAttributes>): BetaGroupSummary {
  return {
    id: resource.id,
    name: resource.attributes.name,
    isInternalGroup: resource.attributes.isInternalGroup,
    publicLinkEnabled: resource.attributes.publicLinkEnabled,
  };
}

function toLocalizationSummary(
  resource: AppleResource<AppleBetaBuildLocalizationAttributes>
): BetaBuildLocalizationSummary {
  return {
    id: resource.id,
    locale: resource.attributes.locale,
    ...(resource.attributes.whatsNew !== undefined && { whatsNew: resource.attributes.whatsNew }),
  };
}

export async function ascBetaGroupsList(appIdentifier: string): Promise<BetaGroupSummary[]> {
  const app = await resolveApp(appIdentifier);
  const response = await asc.get<AppleListResponse<AppleBetaGroupAttributes>>(
    `/v1/apps/${app.id}/betaGroups?limit=200`
  );
  return response.data.map(toGroupSummary);
}

async function resolveBetaGroup(appIdentifier: string, groupIdentifier: string): Promise<BetaGroupSummary> {
  const groups = await ascBetaGroupsList(appIdentifier);
  const match = groups.find(
    (g) => g.id === groupIdentifier || g.name.toLowerCase() === groupIdentifier.toLowerCase()
  );
  if (!match) {
    throw new Error(
      `App "${appIdentifier}" has no beta group matching "${groupIdentifier}". Known groups: ${
        groups.map((g) => g.name).join(", ") || "(none)"
      }`
    );
  }
  return match;
}

export async function ascBetaGroupAddBuild(
  appIdentifier: string,
  groupIdentifier: string,
  buildIdentifier: string
): Promise<{ group: BetaGroupSummary; buildId: string }> {
  const group = await resolveBetaGroup(appIdentifier, groupIdentifier);
  const build = await ascBuildGet(appIdentifier, buildIdentifier);

  try {
    await asc.post(`/v1/betaGroups/${group.id}/relationships/builds`, {
      data: [{ type: "builds", id: build.id }],
    });
  } catch (err) {
    if (err instanceof AppStoreConnectError && err.status === 422 && group.isInternalGroup) {
      throw new Error(
        `${err.message}\n\n` +
          `Note: "${group.name}" is the internal testers group. Internal groups automatically get ` +
          "access to every valid build for the app as soon as it finishes processing — builds cannot " +
          "be explicitly assigned to (or removed from) an internal group. This 422 is expected for " +
          "internal groups; nothing further to do here. Use an external group if you need to control " +
          "which builds specific testers can see."
      );
    }
    throw err;
  }

  return { group, buildId: build.id };
}

function toTesterSummary(resource: AppleResource<AppleBetaTesterAttributes>): BetaTesterSummary {
  return {
    id: resource.id,
    ...(resource.attributes.email !== undefined && { email: resource.attributes.email }),
    ...(resource.attributes.firstName !== undefined && { firstName: resource.attributes.firstName }),
    ...(resource.attributes.lastName !== undefined && { lastName: resource.attributes.lastName }),
    ...(resource.attributes.inviteType !== undefined && { inviteType: resource.attributes.inviteType }),
    ...(resource.attributes.state !== undefined && { state: resource.attributes.state }),
  };
}

/**
 * Lists beta testers, optionally scoped to one beta group and/or filtered by
 * email. Verified against
 * developer.apple.com/documentation/appstoreconnectapi/list_beta_testers
 * (GET /v1/betaTesters, filter[apps]/filter[betaGroups]/filter[email]).
 */
export async function ascBetaTestersList(
  appIdentifier: string,
  groupIdentifier?: string,
  email?: string
): Promise<BetaTesterSummary[]> {
  const app = await resolveApp(appIdentifier);
  const params = new URLSearchParams({ limit: "200" });
  if (groupIdentifier) {
    const group = await resolveBetaGroup(appIdentifier, groupIdentifier);
    params.set("filter[betaGroups]", group.id);
  } else {
    params.set("filter[apps]", app.id);
  }
  if (email) params.set("filter[email]", email);

  const response = await asc.get<AppleListResponse<AppleBetaTesterAttributes>>(
    `/v1/betaTesters?${params.toString()}`
  );
  return response.data.map(toTesterSummary);
}

async function findTesterByEmail(email: string): Promise<BetaTesterSummary | undefined> {
  const response = await asc.get<AppleListResponse<AppleBetaTesterAttributes>>(
    `/v1/betaTesters?filter[email]=${encodeURIComponent(email)}&limit=1`
  );
  const match = response.data[0];
  return match ? toTesterSummary(match) : undefined;
}

/**
 * Adds a tester (by email) to a TestFlight beta group, inviting them to
 * test the app. If the tester already exists on the account (from another
 * group/app), they're linked to this group rather than re-created — Apple
 * only allows one betaTesters resource per email account-wide.
 *
 * Verified against developer.apple.com/documentation/appstoreconnectapi:
 * POST /v1/betaTesters (BetaTesterCreateRequest — attributes: email,
 * firstName?, lastName?; relationships: betaGroups) for a brand-new tester,
 * or POST /v1/betaGroups/{id}/relationships/betaTesters to link an existing
 * one.
 */
export async function ascBetaTesterAdd(
  appIdentifier: string,
  groupIdentifier: string,
  email: string,
  firstName?: string,
  lastName?: string
): Promise<{ tester: BetaTesterSummary; group: BetaGroupSummary }> {
  const group = await resolveBetaGroup(appIdentifier, groupIdentifier);
  const existing = await findTesterByEmail(email);

  if (existing) {
    await asc.post(`/v1/betaGroups/${group.id}/relationships/betaTesters`, {
      data: [{ type: "betaTesters", id: existing.id }],
    });
    return { tester: existing, group };
  }

  const response = await asc.post<{ data: AppleResource<AppleBetaTesterAttributes> }>("/v1/betaTesters", {
    data: {
      type: "betaTesters",
      attributes: {
        email,
        ...(firstName !== undefined && { firstName }),
        ...(lastName !== undefined && { lastName }),
      },
      relationships: {
        betaGroups: { data: [{ type: "betaGroups", id: group.id }] },
      },
    },
  });

  return { tester: toTesterSummary(response.data), group };
}

/**
 * Removes a tester (by email) from one beta group. Does not delete the
 * tester account-wide — they stay invited to any other group/app they're
 * already part of. Verified against
 * developer.apple.com/documentation/appstoreconnectapi:
 * DELETE /v1/betaGroups/{id}/relationships/betaTesters.
 */
export async function ascBetaTesterRemove(
  appIdentifier: string,
  groupIdentifier: string,
  email: string
): Promise<{ email: string; group: BetaGroupSummary }> {
  const group = await resolveBetaGroup(appIdentifier, groupIdentifier);
  const existing = await findTesterByEmail(email);
  if (!existing) {
    throw new Error(`No beta tester found with email "${email}" on this account.`);
  }

  await asc.delete(`/v1/betaGroups/${group.id}/relationships/betaTesters`, {
    data: [{ type: "betaTesters", id: existing.id }],
  });
  return { email, group };
}

export async function ascBetaBuildLocalizationGet(
  appIdentifier: string,
  buildIdentifier: string,
  locale?: string
): Promise<BetaBuildLocalizationSummary[]> {
  const build = await ascBuildGet(appIdentifier, buildIdentifier);
  const response = await asc.get<AppleListResponse<AppleBetaBuildLocalizationAttributes>>(
    `/v1/builds/${build.id}/betaBuildLocalizations?limit=50`
  );
  const localizations = response.data.map(toLocalizationSummary);
  return locale ? localizations.filter((l) => l.locale === locale) : localizations;
}

export async function ascBetaBuildLocalizationUpdate(
  appIdentifier: string,
  buildIdentifier: string,
  locale: string,
  whatsNew: string
): Promise<BetaBuildLocalizationSummary> {
  const localizations = await ascBetaBuildLocalizationGet(appIdentifier, buildIdentifier, locale);
  const target = localizations[0];
  if (!target) {
    throw new Error(
      `Build "${buildIdentifier}" has no beta localization for locale "${locale}". ` +
        "Beta build localizations are created automatically by Apple after upload/processing — " +
        "if the locale is missing, wait for processing to finish or check the locale spelling."
    );
  }

  const response = await asc.patch<{ data: AppleResource<AppleBetaBuildLocalizationAttributes> }>(
    `/v1/betaBuildLocalizations/${target.id}`,
    {
      data: {
        type: "betaBuildLocalizations",
        id: target.id,
        attributes: { whatsNew },
      },
    }
  );
  return toLocalizationSummary(response.data);
}

export interface BetaBuildStatus {
  buildId: string;
  processingState: string;
  expired: boolean;
  internalBuildState?: string;
  externalBuildState?: string;
}

interface AppleBuildBetaDetailAttributes {
  autoNotifyEnabled?: boolean;
  internalBuildState?: string;
  externalBuildState?: string;
}

export async function ascBetaBuildStatus(
  appIdentifier: string,
  buildIdentifier: string
): Promise<BetaBuildStatus> {
  const build = await ascBuildGet(appIdentifier, buildIdentifier);
  const result: BetaBuildStatus = {
    buildId: build.id,
    processingState: build.processingState,
    expired: build.expired,
  };

  try {
    const detail = await asc.get<{ data: AppleResource<AppleBuildBetaDetailAttributes> }>(
      `/v1/builds/${build.id}/buildBetaDetail`
    );
    if (detail.data.attributes.internalBuildState !== undefined) {
      result.internalBuildState = detail.data.attributes.internalBuildState;
    }
    if (detail.data.attributes.externalBuildState !== undefined) {
      result.externalBuildState = detail.data.attributes.externalBuildState;
    }
  } catch {
    // buildBetaDetail may not exist yet while the build is still processing;
    // the base processingState/expired fields above are still useful.
  }

  return result;
}
