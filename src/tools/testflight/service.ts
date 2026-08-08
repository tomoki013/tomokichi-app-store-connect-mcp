import { asc } from "../../asc/client.js";
import { resolveApp } from "../../utils/resolveApp.js";
import { ascBuildGet } from "../builds/service.js";
import type {
  AppleBetaBuildLocalizationAttributes,
  AppleBetaGroupAttributes,
  AppleListResponse,
  AppleResource,
  BetaBuildLocalizationSummary,
  BetaGroupSummary,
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

  await asc.post(`/v1/betaGroups/${group.id}/relationships/builds`, {
    data: [{ type: "builds", id: build.id }],
  });

  return { group, buildId: build.id };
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
