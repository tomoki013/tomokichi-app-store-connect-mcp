import { listVersions } from "../utils/resolveVersion.js";
import { ascIapList } from "../tools/iap/service.js";
import { ascSubscriptionGroupsList } from "../tools/subscriptions/service.js";

/**
 * Flags the caller (agent) states explicitly because they can't be reliably
 * derived from the App Store Connect API. `new_app_submission`, `has_iap`,
 * and `has_subscription` are auto-detected instead — see buildAppContext.
 */
export interface AppReviewContextInput {
  hasAccounts?: boolean | undefined;
  hasUgc?: boolean | undefined;
  usesCamera?: boolean | undefined;
  usesLocation?: boolean | undefined;
  usesContacts?: boolean | undefined;
  usesMicrophone?: boolean | undefined;
  usesBluetooth?: boolean | undefined;
  usesAtt?: boolean | undefined;
  hasAdvertising?: boolean | undefined;
  regulatedIndustry?: boolean | undefined;
}

export type AppContextFlags = Record<string, boolean>;

// A version that ever reached one of these states means this app has
// shipped before, so the current submission is not a "new app" submission.
const APPROVED_STATES = new Set(["READY_FOR_SALE", "PENDING_DEVELOPER_RELEASE"]);

export async function buildAppContext(
  appIdentifier: string,
  versionString: string,
  input: AppReviewContextInput = {}
): Promise<AppContextFlags> {
  const versions = await listVersions(appIdentifier);
  const newAppSubmission = !versions.some(
    (v) => v.versionString !== versionString && APPROVED_STATES.has(v.appStoreState)
  );

  let hasIap = false;
  try {
    hasIap = (await ascIapList(appIdentifier)).length > 0;
  } catch {
    hasIap = false;
  }

  let hasSubscription = false;
  try {
    hasSubscription = (await ascSubscriptionGroupsList(appIdentifier)).length > 0;
  } catch {
    hasSubscription = false;
  }

  return {
    new_app_submission: newAppSubmission,
    has_iap: hasIap,
    has_subscription: hasSubscription,
    has_accounts: input.hasAccounts ?? false,
    has_ugc: input.hasUgc ?? false,
    uses_camera: input.usesCamera ?? false,
    uses_location: input.usesLocation ?? false,
    uses_contacts: input.usesContacts ?? false,
    uses_microphone: input.usesMicrophone ?? false,
    uses_bluetooth: input.usesBluetooth ?? false,
    uses_att: input.usesAtt ?? false,
    has_advertising: input.hasAdvertising ?? false,
    regulated_industry: input.regulatedIndustry ?? false,
  };
}
