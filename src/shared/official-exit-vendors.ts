export type OfficialExitVendorId =
  | 'openai'
  | 'anthropic'
  | 'qwen'
  | 'zhipu'
  | 'moonshot'
  | 'minimax'
  | 'xiaomi'
  | 'deepseek'
  | 'ollama'
  | 'google'
  | 'xai'
  | 'jimeng'
  | 'cursor'
  | 'volcengine'
  | 'opencode'
  | 'antigravity'
  | 'workbuddy'
  | 'devin'
  | 'vertex'
  | 'openrouter'
  | 'azure';

export interface OfficialExitVendorConfig {
  id: OfficialExitVendorId;
  displayName: string;
  allowedHosts: readonly string[];
}

export const OFFICIAL_EXIT_VENDOR_CONFIGS: readonly OfficialExitVendorConfig[] = Object.freeze([
  {
    id: 'openai',
    displayName: 'OpenAI / Codex',
    allowedHosts: ['*.openai.com', '*.chatgpt.com'],
  },
  {
    id: 'anthropic',
    displayName: 'Anthropic / Claude',
    allowedHosts: ['*.anthropic.com', '*.claude.com', '*.claude.ai'],
  },
  {
    id: 'qwen',
    displayName: 'Qwen',
    allowedHosts: ['*.aliyuncs.com'],
  },
  {
    id: 'zhipu',
    displayName: 'Zhipu AI',
    allowedHosts: ['*.bigmodel.cn', '*.z.ai'],
  },
  {
    id: 'moonshot',
    displayName: 'Moonshot / Kimi',
    allowedHosts: ['*.kimi.com', '*.moonshot.ai', '*.moonshot.cn'],
  },
  {
    id: 'minimax',
    displayName: 'MiniMax',
    allowedHosts: ['*.minimax.io', '*.minimaxi.com'],
  },
  {
    id: 'xiaomi',
    displayName: 'Xiaomi MiMo',
    allowedHosts: ['*.xiaomimimo.com'],
  },
  {
    id: 'deepseek',
    displayName: 'DeepSeek',
    allowedHosts: ['*.deepseek.com'],
  },
  {
    id: 'ollama',
    displayName: 'Ollama Cloud',
    allowedHosts: ['ollama.com'],
  },
  {
    id: 'google',
    displayName: 'Google Gemini',
    allowedHosts: ['generativelanguage.googleapis.com'],
  },
  {
    id: 'antigravity',
    displayName: 'Google Antigravity',
    // OAuth profile verification uses Google's standard userinfo endpoint in
    // addition to the token and Cloud Code hosts. Keep this exact host narrow;
    // do not widen the vendor to all of googleapis.com. aicode serves the
    // Antigravity v1alpha API (Gemini Team / unified licenses, config, quota
    // and inference).
    allowedHosts: [
      'oauth2.googleapis.com',
      'www.googleapis.com',
      'cloudcode-pa.googleapis.com',
      'daily-cloudcode-pa.googleapis.com',
      'aicode.googleapis.com',
      'antigravity-hub-auto-updater-974169037036.us-central1.run.app',
    ],
  },
  {
    id: 'workbuddy',
    displayName: 'WorkBuddy',
    // Exact hosts: domestic (CN) and international (AI) accounts each use their
    // own site origin for login, refresh, account, credits and inference.
    allowedHosts: ['www.workbuddy.cn', 'www.workbuddy.ai'],
  },
  {
    id: 'xai',
    displayName: 'xAI',
    allowedHosts: ['*.x.ai', '*.grok.com'],
  },
  {
    id: 'jimeng',
    displayName: 'Jimeng / Dreamina',
    // Intentionally keep registrable-domain scope. Jimeng has changed API
    // endpoints before; narrowing these entries would force needless Node
    // rebuilds whenever another official subdomain is introduced. Completed
    // Image uploads apply through imagex under bytedanceapi.com, then send the
    // bytes to upload hosts returned by ImageX under snssdk.com or
    // bytedancevod.com;
    // completed videos use signed vlabvod.com URLs during query_result downloads;
    // Image 4.0 results use signed byteimg.com URLs;
    // Douyin OAuth QR login uses the exact open.douyin.com host;
    // Dreamina International (SG/US) uses capcut.com, capcutapi.com/.us,
    // byteplusapi.com, ibyteimg.com, ibytedtos.com, byteoversea.com, and
    // bytevcloudapi.com for API, media uploads, and output downloads.
    // Volc VOD may hand ApplyUploadInner callers outside mainland China a
    // Lemon Inc. TOS upload node under vodupload.com, or a Douyin
    // TOS node. Both douyin.com entries stay exact: the rest of that domain is
    // the Douyin consumer site, which the Platform never dials.
    // Dreamina International ImageX and VOD also hand out TikTok TOS upload
    // nodes under tiktokcdn.com (tos-my316-share, tos-my319-share, ...).
    allowedHosts: [
      '*.byteimg.com',
      '*.byted.org',
      '*.bytedanceapi.com',
      '*.jianying.com',
      '*.vlabvod.com',
      '*.snssdk.com',
      '*.bytedancevod.com',
      'open.douyin.com',
      'tos-d-x-lf.douyin.com',
      '*.capcut.com',
      '*.capcutapi.com',
      '*.capcutapi.us',
      '*.capcutcdn.com',
      '*.capcutcdn-us.com',
      '*.ibyteimg.com',
      '*.ibytedtos.com',
      '*.byteplusapi.com',
      '*.byteoversea.com',
      '*.bytevcloudapi.com',
      '*.vodupload.com',
      '*.tiktokcdn.com',
    ],
  },
  {
    id: 'cursor',
    displayName: 'Cursor Desktop',
    // Keep the default narrow: Cursor dashboard RPCs and Agent streaming use
    // fixed hosts, while Grok Bot sandbox descriptors resolve gateway and VNC
    // traffic to dynamic hosts under cursorvm.com.
    allowedHosts: ['api2.cursor.sh', 'agentn.api5.cursor.sh', '*.cursorvm.com'],
  },
  {
    id: 'volcengine',
    displayName: 'Volcengine Ark',
    // Two different registrable domains, both required: inference goes to the
    // data plane, while Coding Plan quota can only be read from the control
    // plane with an AccessKey pair (the inference key is rejected there).
    // Kept as exact hosts rather than a domain pattern: Ark serves
    // pay-as-you-go billing from a sibling path on the same origin, and the
    // Platform already hard-asserts this host on the way out — a wider entry
    // here would only remove a check without enabling anything we use.
    allowedHosts: ['ark.cn-beijing.volces.com', 'open.volcengineapi.com'],
  },
  {
    id: 'opencode',
    displayName: 'OpenCode Go',
    // Exact host, no wildcard: the Go subscription lives under one origin and
    // the Platform hard-asserts the /zen/go/ path prefix on the way out (the
    // same key on /zen/v1/ silently bills per token). A domain pattern here
    // would drop a check without enabling anything the Platform dials.
    allowedHosts: ['opencode.ai'],
  },
  {
    id: 'devin',
    displayName: 'Devin',
    // Exact hosts: inference and account status live on the first origin, and the Platform
    // asserts it before sending a Devin session token. The second serves the CLI release manifest.
    allowedHosts: ['server.self-serve.windsurf.com', 'static.devin.ai'],
  },
  {
    id: 'vertex',
    displayName: 'Google Vertex AI',
    // Exact host: inference and key authorization (countTokens) both use the
    // global endpoint. Regional `*-aiplatform` hosts are not dialed.
    allowedHosts: ['aiplatform.googleapis.com'],
  },
  {
    id: 'openrouter',
    displayName: 'OpenRouter',
    // Exact host: inference (Chat, Messages, Responses) and key authorization
    // (/api/v1/key, /api/v1/credits) all use it.
    allowedHosts: ['openrouter.ai'],
  },
  {
    id: 'azure',
    displayName: 'Azure OpenAI',
    // Each Azure OpenAI / AI Foundry resource lives on its own subdomain under
    // these three service domains; the Platform validates the resource
    // hostname before dialing.
    allowedHosts: ['*.openai.azure.com', '*.cognitiveservices.azure.com', '*.services.ai.azure.com'],
  },
]);

export const DEFAULT_OFFICIAL_EXIT_ALLOWED_HOSTS: readonly string[] = Object.freeze([
  ...new Set(OFFICIAL_EXIT_VENDOR_CONFIGS.flatMap((vendor) => vendor.allowedHosts)),
]);
