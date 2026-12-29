# tomokichi-app-store-connect-mcp

This project is a local, stdio-only MCP server for App Store Connect. It is one half of a
two-server setup used from Claude Code — the other half is Apple's official Xcode MCP.

## Architecture

**Xcode operations** (build, test, archive, project/source inspection and editing, SwiftUI
previews, Xcode/Apple documentation lookup):

Use Apple's official Xcode MCP via:

```bash
xcrun mcpbridge
```

Do **NOT** implement Xcode project manipulation, `xcodebuild` wrapping, or any Xcode-adjacent
tooling in this repository. If a task needs Xcode, it belongs in the `xcode` MCP server, not here.

**App Store Connect operations** (apps, builds, TestFlight, App Store versions, metadata,
screenshots, review submission):

Use this project's MCP server (`tomokichi-app-store-connect-mcp` in `claude mcp list`).

Claude Code is the orchestrator that calls both servers in sequence — neither server calls the
other.

```
Claude Code
├── xcode              (Apple's official Xcode MCP — xcrun mcpbridge)
└── tomokichi-app-store-connect-mcp   (this project)
```

## Security

Never:
- print private key (`.p8`) contents, in logs, errors, or tool output
- print JWTs
- print `Authorization` header values
- commit credentials (`.p8`, `.env`, anything matching `credentials.*` / `secrets.*`)
- move or copy `.p8` files into this repository — they live under
  `~/.config/appstore-connect-mcp/` (historical storage name, or wherever `ASC_PRIVATE_KEY_PATH` points), outside any git working tree
- read the private key file except when actually signing a JWT (`src/auth/jwt.ts` via
  `src/auth/config.ts`)
- add a generic "call any App Store Connect endpoint" tool — every capability is a small, named,
  typed tool (see `src/tools/`)

`src/asc/client.ts` is the only module that attaches the `Authorization` header, and it is not
itself exposed as an MCP tool.

## Development

- Use `mise` for toolchain versions (Node, pnpm) — see `mise.toml`.
- Use `pnpm` for package management.
- Use TypeScript, strict mode, ESM (`NodeNext`).
- Commands: `mise run dev` / `mise run build` / `mise run typecheck` / `mise run test`.

## Philosophy

- Prefer small, explicit, named MCP tools (`asc_apps_list`, `asc_build_status`, …) over one
  generic action tool that takes an `action` string.
- Read operations (`asc_*_list`, `asc_*_get`, `asc_*_status`) are always safe to call freely.
- Write operations (`asc_metadata_update`, `asc_version_create`, `asc_beta_group_add_build`, …)
  change App Store Connect state but are reversible/low-risk; support `dryRun` where practical.
- Destructive/release operations (`asc_submit_for_review`, `asc_screenshot_delete`) are marked as
  such in the tool title and description. `asc_submit_for_review` specifically requires an
  explicit interactive macOS confirmation dialog (`src/security/confirm.ts`) before it does
  anything — an agent calling the tool can never cause a submission by itself.
- Writes that reach customers, testers, money or App Review, or that delete something, also ask in a
  macOS dialog on every call. The list is `CONFIRMED_TOOLS` in `src/security/guard.ts`; add a new
  tool of that kind there. With `dryRun` support the dialog shows the preview. `dryRun: true` never asks.
- Annotations (`readOnlyHint`, `destructiveHint`) are set for every tool in the same file, from the
  title prefix and `ADDITIVE_TOOLS`.
- Tool titles are prefixed `[Read]`, `[Write]`, or `[Destructive/Release]` so an agent (or a human
  skimming `claude mcp list`) can tell risk level at a glance without reading the full description.
- `asc_build_upload` and `asc_screenshot_upload` (`src/tools/uploads/`, `src/tools/screenshots/`)
  are implemented against Apple's actual published App Store Connect API schema
  (BuildUpload/BuildUploadFile and AppScreenshotSet/AppScreenshot, both verified field-by-field
  against developer.apple.com/documentation/appstoreconnectapi, not guessed) — if either needs to
  change, re-verify against the current docs rather than inferring from the existing code.
- `asc_submit_for_review` uses the current ReviewSubmission API
  (`reviewSubmissions`/`reviewSubmissionItems`, App Store Connect API 1.7+), not the older
  `appStoreVersionSubmissions` endpoint — re-verify against Apple's docs before changing it.
- Things with no public API (App Privacy Nutrition Labels/data-usage responses) are marked
  `manualRequired`/`unsupportedByPublicApi` (see `src/asc/unsupportedByPublicApi.ts`) rather than
  faked. `asc_release_preflight` surfaces these explicitly so they can't be silently missed.
- Review-readiness questions the public API genuinely cannot answer (physical-device testing,
  what the app does, regional differences, ...) live in `review-knowledge/` and are surfaced by
  `asc_app_review_preflight` as `NEEDS_USER_CONFIRMATION` — never guessed, never silently skipped.
  See "Review Knowledge Base" in README.md and `src/reviewKnowledge/`.

## Release orchestration

When the user says something like **"submit this app to App Store review"** / "App Store審査に出して",
follow this sequence, combining the `xcode` MCP (Build/Test/Version/Build-number/Archive/Export —
this server never does any of that) with this server's tools:

```
1. git status                                     (know what you're about to ship)
2. xcode MCP: Build
3. xcode MCP: Test
4. asc_build_latest                                → suggestedNextBuildNumber
5. xcode MCP: set MARKETING_VERSION / CURRENT_PROJECT_VERSION
6. xcode MCP: Archive / Export                     → .ipa
7. asc_build_upload                                (this server)
8. asc_build_wait                                  (poll until VALID or FAILED/TIMEOUT)
9. asc_version_ensure                              (create the App Store version if it doesn't exist)
10. asc_release_sync   (if the app repo has .appstore/) — otherwise use the individual
    asc_metadata_update / asc_app_info_localization_update / asc_availability_update /
    asc_age_rating_update / asc_pricing_* / asc_content_rights_update tools directly
11. asc_version_select_build
12. asc_release_preflight                          → confirm `ready: true`
12a. asc_app_review_preflight                       → resolve every NEEDS_USER_CONFIRMATION with
                                                     the human (see Review Knowledge Base below)
                                                     before calling asc_submit_for_review
13. asc_submit_for_review                          (runs asc_release_preflight again internally,
                                                     then shows the macOS confirmation dialog —
                                                     it does NOT re-run asc_app_review_preflight,
                                                     so step 12a must actually be resolved first)
```

**Never:**
- submit while `xcode` MCP tests are failing
- call `asc_submit_for_review` while the build is still `PROCESSING` (wait for `asc_build_wait`
  to reach a terminal state first)
- ignore a `fail` in `asc_release_preflight` — `asc_submit_for_review` already refuses to proceed
  on a hard fail, but don't route around that by editing state directly
- submit without the human's explicit confirmation in the macOS dialog — there is no flag or
  parameter that skips it
- print/log/return secrets: private keys, JWTs, `Authorization` headers, or demo account
  passwords (`asc_review_get` never returns the password — only `demoAccountConfigured`)

## Conventions

- **Versioning (`MARKETING_VERSION` / App Store version, `x.y.z`)**:
  - `x` — アプリの価値を変えるような大規模な変更・大きな新機能
  - `y` — それ以外の機能追加・機能修正
  - `z` — バグ修正のみ
- **Copyright**: `<year> Tomokichi`（`<year>` はリリース年。`asc_release_preflight` /
  `.appstore/appstore.yml` の `release.copyright` に対応）
- **Support URL**: `https://<appName>.tmkch.io`（アプリごとの簡易サポートページ。問い合わせ導線
  〔メール/フォーム〕とFAQがあれば十分。生きたページである必要あり）
- **Marketing URL**: `https://tmkch.io`（アプリ個別ではなくポータル固定）
- **Privacy Policy URL**: `https://<appName>.tmkch.io/privacy`
- **Primary language**: 英語（`en-US`）。日本語（`ja`）ローカライズは常に必須
- **Release type**: `AFTER_APPROVAL`（審査通過後に自動リリース。手動リリースにしたい特別な事情がない限り固定）
- **Review contact (default)**: このリポジトリは公開のため実値は `CLAUDE.local.md`（gitignore対象）
  に記載。`.appstore/appstore.yml` の
  `review.contactFirstName/contactLastName/contactEmail/contactPhone` のデフォルト値として使う
  （アプリごとに上書き可）
- **IAP product ID naming**: `io.tmkch.<app>.<feature>`（例: `io.tmkch.myapp.removeads`）。
  reference nameも同じ `<app>.<feature>` の単語をベースに命名する

これらはアプリごとの `.appstore/appstore.yml` に明示的に設定するか、`asc_metadata_update` /
`asc_app_info_localization_update` / `asc_review_update` / `asc_iap_create` 呼び出し時にこの規約を
デフォルトとして適用する。

## SSOT config (optional)

An app repo can define `.appstore/appstore.yml` plus per-locale text files
(`.appstore/<locale>/{name,subtitle,description,keywords,promotional_text,whats_new}.txt`) as a
single source of truth. `asc_release_sync` reads it (via `src/config/ssotLoader.ts`, which never
reads outside `<projectRoot>/.appstore/` — see `src/utils/projectPath.ts`) and diffs it against
the live App Store Connect state, only writing fields that actually changed. Secrets in that file
are referenced by env var name only (`review.usernameEnv` / `review.passwordEnv`) — never as a
literal value; the schema (`src/config/ssotSchema.ts`) rejects a literal `password`/`username`
key outright.

開発時は tomoki013/tomokichi-development-rules の審査済み固定版の governance/v1/ADOPTION.md を読み、正本ルートから node governance/v1/dev.mjs doctor OWNER/REPO を実行する。PJの共通判断をそのファイルとCLIに集約する。開始・終了は同手順のstartとfinishで確認する。登録不明、未実行、権限不明は保留。対象SHAの公開はOwnerの別判断。
共通の改善提案・緊急報告・承認範囲は同じ固定版の common/DEVELOPMENT_BASELINE.md に従う。
