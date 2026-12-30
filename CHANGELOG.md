# Changelog

All notable changes to Wokey Provider Node are documented here. The format is
based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project aims to follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed
- Update `ws` to 8.23.1, which fixes a memory-exhaustion DoS in automatic pong
  responses (GHSA-37g9-w4hg-h9qr).
- Accept bulk-transfer windows up to 16 MiB (was 4 MiB) and raise the default
  connection queue budget to 64 MiB. A session sends at most one window per
  round trip, so 4 MiB held a 300 ms path to about 13 MB/s.
- Advertise `window_floor_v1`: once Platform selects it, a credential data
  channel's queue budget is never split below two bulk windows. Splitting the
  budget evenly across credentials left nodes with more than about twelve of
  them no room for any bulk session.

### Added
- Allow official exit to `*.tiktokcdn.com`, the TikTok TOS upload nodes
  Dreamina International ImageX and VOD assign to reference images, video and
  audio.
- Allow official exit to `tos-d-x-lf.douyin.com`, a Volc VOD upload node Jimeng
  assigns to reference video and audio. Exact host only.
- Allow official exit to `aicode.googleapis.com` for the Antigravity v1alpha
  API, which carries Gemini Team / unified licenses, config, quota and
  inference. Exact host only.
- Add the `azure` official exit vendor for Azure OpenAI / AI Foundry resources
  on `*.openai.azure.com`, `*.cognitiveservices.azure.com` and
  `*.services.ai.azure.com`.
- Allow official exit to `*.vodupload.com` for Volc VOD Jimeng reference-video
  upload nodes outside mainland China.
- Allow official exit to `www.workbuddy.ai` for WorkBuddy International accounts
  (alongside `www.workbuddy.cn`), and support authorizing WorkBuddy International
  from the node console. Exact host only.
- Allow official exit to `*.capcut.com`, `*.capcutapi.com`, `*.capcutapi.us`,
  `*.capcutcdn.com`, `*.capcutcdn-us.com`, `*.ibyteimg.com`, `*.ibytedtos.com`,
  `*.byteplusapi.com`, `*.byteoversea.com`, and `*.bytevcloudapi.com` for
  Dreamina International (SG/US) OAuth / Canvas CLI and Cookie credentials.
- Allow official exit to `open.douyin.com` for Jimeng Douyin OAuth QR cookie
  authorization. Exact host only.

### Removed
- Remove local Jimeng / Dreamina CLI installation, keychain credential
  capture, local video execution, and local console Jimeng CLI authorization
  from Provider Node. All Jimeng and Dreamina traffic now flows strictly as
  encrypted official-exit tunnels initiated by Wokey Platform.
- Allow official exit to `openrouter.ai` so OpenRouter API keys can be hosted.
  Exact host only.
- Allow official exit to `aiplatform.googleapis.com` so Google Vertex AI API
  keys can be hosted. Exact host only.
- Devin browser authorization in the console: the node listens on a free
  loopback port for the sign-in callback and hands the code to the Platform.
  A callback URL from a browser on another machine can be pasted instead.
- Allow official exit to `server.self-serve.windsurf.com` and `static.devin.ai`
  so Devin subscriptions can be hosted. Exact hosts only; the Platform asserts
  the first before sending a Devin session token, and the second serves the CLI
  release manifest.
- Allow official exit to `opencode.ai` so OpenCode Go subscriptions can be
  hosted. Exact host only; the Platform asserts the `/zen/go/` path prefix.
- Report `dnsMs`, `tcpConnectMs`, `resolvedAddressCount`, `connectAttempts`
  and `connectTimeoutMs` in official-exit transport diagnostics. Failed
  connects also carry the last attempted address.

### Fixed
- Export Devin console authorization handlers (`startDevinOAuth`,
  `copyDevinAuthorizationLink`, `submitDevinCallbackUrl`) onto `window` so they
  survive the IIFE console bundle, open the Devin sign-in window synchronously
  on click to avoid popup blockers, and surface callback submission results
  immediately.
- Pin `semver` to `^7.8.6` in overrides to address GHSA-rfgr-cjwv-66j6.
- `wokey-node <command> --help` (or `-h`) now prints that command's usage and
  changes nothing. Before, the service wrappers ignored everything after the
  command, so `wokey-node uninstall-service --help` removed the service and,
  on Linux and Windows, `wokey-node update --help` reinstalled the node.
  `wokey-node help <command>` works too, and commands that take no arguments
  now reject extra ones with exit code 64 instead of running.
- Fix `wokey-node update` on macOS failing with `invalid bundle`. Releases
  now publish a Sigstore protobuf bundle (older updaters still require it), and
  the macOS runtime updater verifies the HTTPS release checksums plus the
  Platform-supplied artifact hash instead of the Sigstore bundle.
- Show a network-interception hint in the local console when the node's
  network answers the vendor TLS handshake itself (non-TLS reply or an
  untrusted certificate) during authorization.
- Pin vulnerable transitive runtime dependencies to patched releases so the
  tagged release can pass the dependency audit.
- Preserve the vendor's whitelisted status, code, and message when Platform
  forwards a failed authorization response, and show the vendor region error
  with the raw response details in the local console.
- Preserve the final upstream response bytes when an official-exit socket closes
  while Platform flow-control credit is exhausted, and report the remote close
  only after the buffered tail drains.
- Use bounded happy-eyeballs address attempts for official-exit connects and
  classify aggregate connection failures from all attempted address errors.
- Rewrite leftover public-site bind URLs (`https://wokey.ai/internal/provider/bind`)
  onto the primary control endpoint before the nodey fallback runs, so one-click
  bind from the Provider page actually tries both dedicated endpoints.
- Bound each bind HTTP attempt to 10s so a blackholed primary flips to the
  fallback instead of hanging on the OS TCP timeout.
- Bound official-exit vendor DNS + TCP connect by how long Platform waits for
  the open response (`openTimeoutMs`, 15s on Platforms that don't send it)
  minus a 3s margin, instead of the whole request deadline (~290s). Slow or
  failed vendor connects are now reported as `dns_failed` / `connect_timeout`
  rather than surfacing as a Platform open timeout.

### Changed
- Advertise the versioned `platform_persona` OAuth egress capability and proxy
  Codex, Claude, Grok, Kimi, and Cursor authorization control to Platform.
- Keep PKCE/device state and vendor token responses on Platform; remove the
  Provider Node native OAuth and Cursor polling implementations.

## [0.1.81]

### Changed
- Keep credential-channel reconnect and liveness diagnostics in the local
  status surface instead of duplicating Platform-owned channel health in
  heartbeat messages.

## [0.1.80]

### Added
- Report bounded credential-channel health metrics to the Platform without
  exposing credential identifiers.

### Changed
- Omit credential-channel metrics from normal heartbeats, report them while
  degraded or reconnecting, when liveness timeout counts change, and once on
  recovery so the Platform does not retain stale abnormal state.

## [0.1.79]

### Fixed
- Reconcile credential-scoped data channels that stop receiving Platform
  activity without delivering a WebSocket close event, then reconnect them
  through the existing bounded handshake queue.
- Drive independent ping/pong liveness probes so channel recovery does not
  depend on the Platform heartbeat interval, while enforcing at least three
  probe periods before declaring a timeout.

### Added
- Expose credential-channel readiness, reconnect backlog, and liveness timeout
  counters in the local status response for rollout verification.

## [0.1.78]

### Added
- Report Provider Node auto-upgrade receipt, skip, failure, rollback, and
  verification status to the Platform with the rollout identity and durable
  post-restart replay.

### Changed
- Let the Platform own the total credential data-channel plan while the node
  retains a bounded concurrent-handshake limit to establish large plans in
  controlled batches.

## [0.1.77]

### Fixed
- Keep first-byte and non-streaming requests on the existing five-minute
  deadline while allowing an active streaming response to remain idle for up
  to 30 minutes between response bytes.

## [0.1.76]

### Fixed
- Persist the validated Node.js interpreter before the macOS package starts
  its LaunchAgent, so installations using nvm, fnm, Volta, or Conda do not
  fail the first health check.
- Discover supported version-managed Node.js runtimes during direct `.pkg`
  installation using bounded paths, console-user execution, and probe
  timeouts; also repair the user data directory and node hint permissions.

## [0.1.75]

### Fixed
- Allow Jimeng / Dreamina Image 4.0 results to download from signed
  `*.byteimg.com` URLs through the official exit.

## [0.1.68]

### Added
- Allow Jimeng / Dreamina image uploads to use the official
  `*.bytedanceapi.com` root domain and future subdomains.

### Fixed
- Classify reference-media upload DNS and transport failures as retryable,
  reset the durable submission receipt safely, and permit a clean resubmit
  instead of persisting a terminal upstream task failure.

### Security
- Update the transitive `fast-uri` dependency to `3.1.5` to address its host
  confusion advisory.

## [0.1.67]

### Fixed
- Allow completed Jimeng / Dreamina videos to download from signed
  `*.vlabvod.com` media URLs, preventing successful upstream jobs from being
  left in repeated `jimeng_cli_process_failed` polling states.
- Preserve the CLI's default aspect-ratio behavior when Platform omits the
  optional `ratio` field.
- Report privacy-safe CLI failure diagnostics (exit status plus stderr byte
  count and SHA-256) without exposing raw stderr or credential material.

## [0.1.54]

### Added
- Capture the Jimeng account ID, account name, VIP level, credit balance, and
  CLI permission during authorization so the Platform can identify shared
  accounts without exposing credential secrets.

### Fixed
- Preserve Jimeng account metadata when the CLI refreshes credentials during
  video generation.
- Reuse and safely restore native Dreamina credentials across macOS, Windows,
  and Linux authorization flows, including malformed-state recovery.

## [0.1.50]

### Fixed
- Preserve structured OAuth and Platform failures instead of collapsing known
  errors into `internal_error`, including upstream status, retryability, and a
  request ID for unexpected failures.
- Classify authorization DNS, connection timeout, TLS, rate-limit, region,
  invalid-response, and service-availability failures with stable error codes.
- Show actionable English and Chinese console guidance for node binding,
  authorization, Platform connectivity, credential identity, and local auth
  file failures.
- Do not treat a structured Codex 403 such as
  `unsupported_country_region_territory` as a still-pending device flow.

## [0.1.49]

### Fixed
- Allow Claude browser-session bootstrap requests to reach `claude.ai` through
  the default official-exit allowlist.

## [0.1.48]

### Added
- Negotiated `buffered_v1` early data for official-exit binary tunnels, with a
  64 KiB pre-connect limit, ordered flush, cancellation cleanup, and byte
  diagnostics.

### Fixed
- Allow Qwen DashScope and Token Plan endpoints through the official-exit
  allowlist with `*.aliyuncs.com`.

## [0.1.47]

### Added
- Dual-stack official-exit transport with explicit binary-frame negotiation,
  credit-based backpressure, wire/payload byte accounting, and bounded 1 MiB
  WebSocket messages while retaining JSON compatibility.
- Drain notice/ack coordination so auto-upgrades wait for the platform to stop
  assigning work and for the node's in-flight requests to finish.

### Changed
- Local credential discovery now persists privacy-safe binding references and
  only displays credentials that were authorized or imported on this node.
- The local console uses the Deep Current visual treatment and clearer setup,
  credential, and xAI/Grok guidance.

### Fixed
- Linux installation now keeps apt and needrestart non-interactive, avoids
  restarting unrelated services, and falls back to the tarball when the active
  Node.js runtime is not managed by dpkg.
- Platform-input and upstream-output backpressure now have independent timeout
  tracking, preventing activity on one direction from hiding a stalled peer.

## [0.1.37]

### Fixed
- Fixed the relay endpoint failover never alternating. A single failed connect
  emits both `error` and `close`, so the reconnect handler ran twice and toggled
  the direct↔fallback choice twice (net zero), leaving the bridge stuck retrying
  the same unreachable endpoint. The endpoint now flips exactly once per failed
  attempt, so a node whose current endpoint becomes unreachable actually moves to
  the other one. (Binding still seeds the right endpoint, so this only affected
  runtime failover after the initial connect.)

## [0.1.36]

### Changed
- The node now remembers which platform endpoint is reachable. When bind reaches
  the platform only via the fallback endpoint, it records that preference so the
  WebSocket relay connects straight to the fallback instead of trying the dead
  direct endpoint first on every (re)connect. The bridge also persists whichever
  endpoint it settles on, so the preference survives restarts and still recovers
  to the direct endpoint if it becomes reachable again.

## [0.1.35]

### Fixed
- Bound the platform connect/upgrade with a 10s handshake timeout. Previously a
  blocked or blackholed primary endpoint (firewall silently dropping packets)
  could hang on the OS TCP timeout for ~2 minutes before the bridge flipped to
  the fallback endpoint, so a node with a reachable fallback still looked
  permanently disconnected. It now flips within seconds.

## [0.1.34]

### Added
- Provider link fallback for networks that block the bare origin IP but not the
  domain (e.g. some mainland China ISPs). The bridge and the bind path retry
  through a CDN-proxied endpoint (`node.wokey.ai` → `nodey.wokey.ai`) when the
  direct one is unreachable, and stick to whichever endpoint connects. This is a
  runtime fallback only — the direct host remains the persisted source of truth.
- A 30s WebSocket keepalive ping so the relay survives CDN idle timeouts.

### Changed
- Binding now reports `platform_unreachable` (with a clear localized console
  message) when neither the direct nor the fallback endpoint can be reached,
  instead of a generic `internal_error`. Genuine binding-code rejections are
  still surfaced verbatim.

## [0.1.33]

### Fixed
- The background service could fail to start when Node.js was installed only
  through a version manager (nvm/fnm/volta): the service runs with a minimal
  PATH (launchd on macOS, systemd `--user` on Linux, Scheduled Task on Windows)
  that does not include the user's interactive shell environment, so `serve`
  could not find the `node` the CLI had resolved, and it crash-looped while the
  service still reported "loaded". The launchers now record the resolved
  interpreter on `restart`/`install`/`start` and reuse it for the service,
  closing the gap. Set `PROVIDER_NODE_NODE` to override.
- `wokey-node restart`/`start` no longer report "started" before verifying the
  console is reachable. They now poll `http://<host>:<port>/api/status` (up to
  `PROVIDER_CONSOLE_READY_TIMEOUT`, default 15s); on success they print the
  console URL, and on failure they print the tail of the service error log and
  exit non-zero instead of falsely claiming success.

### Added
- `wokey-node logs` on macOS, tailing the service stdout/stderr logs (the verb
  was already documented and available on Linux/Windows but missing on macOS).

## [0.1.32]

### Changed
- Local credential auto-scan in the node console is paused (UI-only). The
  Credentials section no longer scans for or imports on-machine Codex /
  Claude Code OAuth files, and the "Scan credentials" button is hidden;
  onboarding goes through manual add (browser OAuth, device code, or pasting a
  token). This removes the confusing detect-but-can't-import states (credentials
  living in the OS credential store, Claude Desktop vs Claude Code) and the
  post-import refresh-token rotation problem. Local-detect server endpoints are
  unchanged; re-enable by flipping `LOCAL_AUTH_SCAN_ENABLED` in the console.

## [0.1.31]

### Changed
- OAuth credential authorization no longer self-refreshes the access token on
  the node. Token validity and account identity are established platform-side
  at write time (through the credential's bound provider node, fingerprint-
  matched), so a node-side refresh — which would egress the node's own TLS
  fingerprint, inconsistent with the credential's rendered inference identity —
  is no longer performed. Freshly minted tokens (device-code / code-exchange)
  and CLI-maintained `~/.codex/auth.json` tokens are unaffected.

### Removed
- The unused `POST /api/oauth/codex/refresh` and `POST /api/oauth/anthropic/refresh`
  console endpoints, plus the now-dead token-refresh helpers.

## [0.1.30]

### Added
- Auto-upgrade: platform pushes `platform.upgrade_available` via WebSocket;
  node drains in-flight requests, spawns the existing update command, and lets
  the OS supervisor restart the new version. Crash-loop detection (3-strike
  rollback) and 60-second stability verification are built in. Opt out with
  `autoUpdate: false` in `provider-node.json`.
- Official-exit domain allowlist widened from exact subdomains to wildcard
  apex domains (`*.openai.com`, `*.anthropic.com`, `*.claude.com`, etc.) so
  vendor OAuth and auxiliary endpoints are covered automatically.
  `googleapis.com` and `aliyuncs.com` remain pinned to exact subdomains to
  avoid over-permitting.

## [0.1.29]

### Added
- The one-line installers now install Node.js 20+ automatically when it is
  missing or too old, instead of aborting with a "Node.js 20 or newer is
  required" error. Coverage spans all supported platforms: winget or the
  official MSI on Windows (x64/arm64/x86); Homebrew or the official universal
  `.pkg` on macOS; NodeSource (apt), `apk` on Alpine, or the official prebuilt
  binaries on Linux (x64/arm64/armv7l/ppc64le/s390x). When automatic
  installation is unavailable, the installer prints a clear manual-install
  message.

## [Unreleased]

### Added
- Operator egress allowlist for the official-exit tunnel
  (`PROVIDER_OFFICIAL_EXIT_ALLOWED_HOSTS`); defaults to the supported official
  vendor host list in `src/shared/official-exit-vendors.ts`; unrestricted `*`
  egress is not supported.
- Cosign keyless signing of release `checksums.txt`; installers verify the
  signature when `cosign` is present.
- Local console served from a built asset; uniform `{ ok, error }` API envelope
  via a global error handler.
- Biome lint + format, CI lint gate, and HTTP integration tests.

### Changed
- At-rest config is written `0600`; the env master key is derived via scrypt.
- Release installers no longer require users to preinstall `cosign`; SHA-256
  package verification remains mandatory, and `cosign` provenance verification
  runs automatically when available or when strict mode is requested.
- Provider bridge WebSocket connections now send `x-provider-node-id` in
  addition to the `node_id` query parameter, matching the production Platform
  authentication path while retaining log correlation compatibility.
- Provider bridge WebSocket connections no longer append `node_id` to the URL;
  node identity is sent only via headers to avoid putting it in URL logs.

### Security
- Config secrets remain encrypted (AES-256-GCM) at rest; browser cookie/session
  import is unsupported.
