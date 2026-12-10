import type { OfficialExitVendorId } from './official-exit-vendors.js';

export type ProviderCapabilityVendor = OfficialExitVendorId | 'mock';

export interface ProviderCapability {
  model: string;
  vendor: ProviderCapabilityVendor;
  routeMode?: ProviderRouteMode;
  supportsStreaming: boolean;
  supportsTools: boolean;
  officialExit?: ProviderOfficialExitMetadata;
}

export type ProviderRouteMode = 'dev_mock' | 'dev_compatible' | 'official_exit';

export type ProviderNodeRuntimeMode = 'development' | 'official_exit';

export interface ProviderOfficialExitMetadata {
  routeMode: 'official_exit';
  dataProtocols?: OfficialExitDataProtocol[];
}

export type OfficialExitDataProtocol = 'json_base64_v1' | 'binary_v1';
export type OfficialExitEarlyDataProtocol = 'buffered_v1';
export type OfficialExitLifecycleProtocol = 'request_v1' | 'persistent_tunnel_v1';
export type OfficialExitTrafficClass = 'interactive' | 'bulk';

/**
 * window_floor_v1: a credential data channel's queue budget is never split
 * below two bulk windows, so every channel can carry a full bulk session.
 */
export type OfficialExitBulkChannelBudget = 'window_floor_v1';

export interface OfficialExitBulkTransferCapabilities {
  minInitialWindowBytes: number;
  maxInitialWindowBytes: number;
  maxConnectionQueueBytes: number;
  channelBudgets?: OfficialExitBulkChannelBudget[];
}

export interface ProviderTransportCapabilities {
  officialExitDataProtocols?: OfficialExitDataProtocol[];
  officialExitEarlyDataProtocols?: OfficialExitEarlyDataProtocol[];
  officialExitLifecycleProtocols?: OfficialExitLifecycleProtocol[];
  officialExitBulkTransfer?: OfficialExitBulkTransferCapabilities;
  flowControl?: Array<'credit_v1'>;
  maxBinaryFrameBytes?: number;
  credentialDataChannels?: {
    protocolVersions: Array<1>;
    /** @deprecated Legacy nodes used this as a second total-count ceiling. */
    maxChannels?: number;
    maxCredentialBindings?: number;
    maxLiveChannels?: number;
    supportsLazyChannels?: boolean;
    idleTimeoutMs?: number;
    maxConcurrentHandshakes: number;
  };
}

export interface ProviderOfficialExitCapability {
  routeMode: 'official_exit';
  officialExit: ProviderOfficialExitMetadata;
}

export type ProviderNodeCapability = ProviderCapability | ProviderOfficialExitCapability;

export interface OfficialExitHealth {
  status: 'healthy' | 'degraded';
  activeSessions: number;
  recentConnectErrorRate: number;
  recentTimeoutRate: number;
  avgConnectLatencyMs?: number;
  avgBytesPerSession?: number;
  observedExitIp?: string;
  lastCheckAt: string;
  reasonCodes: string[];
}

export const CURSOR_AUTH_CONTROL_PROTOCOL_VERSION = 1;
export type CursorAuthControlProtocolVersion = typeof CURSOR_AUTH_CONTROL_PROTOCOL_VERSION;
export const PROVIDER_OAUTH_EGRESS_CONTROL_PROTOCOL_VERSION = 1;
export type ProviderOAuthEgressControlProtocolVersion = typeof PROVIDER_OAUTH_EGRESS_CONTROL_PROTOCOL_VERSION;
export const ANTIGRAVITY_BROWSER_AUTH_CONTROL_PROTOCOL_VERSION = 1;
export type AntigravityBrowserAuthControlProtocolVersion = typeof ANTIGRAVITY_BROWSER_AUTH_CONTROL_PROTOCOL_VERSION;

export interface ProviderNodeControlCapabilities {
  /** Platform owns PKCE/tokens/persona; the node only carries rendered TCP egress. */
  credentialOAuthEgress?: {
    protocolVersions: ProviderOAuthEgressControlProtocolVersion[];
    implementation: 'platform_persona';
  };
  /** Catches the Google loopback callback for a dashboard-started authorization. */
  antigravityBrowserAuth?: {
    protocolVersions: AntigravityBrowserAuthControlProtocolVersion[];
  };
  cursorAuth?: {
    protocolVersions: CursorAuthControlProtocolVersion[];
    implementation: 'native_oauth';
    implementationVersion: string;
  };
}

export interface PlatformCursorAuthStart {
  type: 'platform.cursor_auth_start';
  protocolVersion: CursorAuthControlProtocolVersion;
  requestId: string;
  flowId: string;
  providerId: string;
  nodeId: string;
  deadlineMs: number;
}

export interface PlatformCursorAuthCancel {
  type: 'platform.cursor_auth_cancel';
  protocolVersion: CursorAuthControlProtocolVersion;
  requestId: string;
  flowId: string;
  nodeId: string;
}

export interface ProviderCursorAuthStarted {
  type: 'provider.cursor_auth_started';
  protocolVersion: CursorAuthControlProtocolVersion;
  requestId: string;
  flowId: string;
  nodeId: string;
  authorizationUrl: string;
  expiresAt: string;
}

export interface ProviderCursorAuthCompleted {
  type: 'provider.cursor_auth_completed';
  protocolVersion: CursorAuthControlProtocolVersion;
  requestId: string;
  flowId: string;
  nodeId: string;
  encodedCredentialBundle: string;
}

export type CursorAuthFailureStage =
  | 'launch'
  | 'browser_authorization'
  | 'credential_validation'
  | 'credential_capture'
  | 'cleanup';

export interface ProviderCursorAuthFailed {
  type: 'provider.cursor_auth_failed';
  protocolVersion: CursorAuthControlProtocolVersion;
  requestId: string;
  flowId: string;
  nodeId: string;
  stage: CursorAuthFailureStage;
  errorCode: string;
  retryable: boolean;
  exitCode?: number;
  diagnostic?: string;
}

export interface ProviderHello {
  type: 'provider.hello';
  nodeId: string;
  providerId: string;
  nodeVersion: string;
  nodeBuildHash?: string;
  runtimeMode?: ProviderNodeRuntimeMode;
  capabilities: ProviderNodeCapability[];
  transportCapabilities?: ProviderTransportCapabilities;
  controlCapabilities?: ProviderNodeControlCapabilities;
  officialExit?: OfficialExitHealth;
  acceptingSessions?: boolean;
}

export interface ProviderNodeRuntimeIdentity {
  osType: string;
  osVersion: string;
  osArch: string;
}

export interface ProviderHeartbeat {
  type: 'provider.heartbeat';
  nodeId: string;
  inFlight: number;
  healthy: boolean;
  lastErrorCode?: string;
  riskState?: 'ready' | 'cooling_down' | 'auth_invalid';
  cooldownUntil?: string;
  consecutiveFailures?: number;
  capabilities?: ProviderNodeCapability[];
  officialExit?: OfficialExitHealth;
  acceptingSessions?: boolean;
}

export type ProviderUpgradePhase =
  | 'received'
  | 'skipped'
  | 'failed'
  | 'rolled_back'
  | 'verified';

export interface ProviderUpgradeStatus {
  type: 'provider.upgrade_status';
  nodeId: string;
  rolloutId?: string;
  currentVersion: string;
  targetVersion: string;
  phase: ProviderUpgradePhase;
  reason?: string;
  retryable?: boolean;
  retryAfter?: string;
  observedAt: string;
}

export interface ProviderDrainNotice {
  type: 'provider.drain';
  requestId: string;
  nodeId: string;
  acceptingSessions: false;
}

export interface ProviderCredentialMirrorUpdate {
  type: 'provider.credential_mirror_update';
  requestId: string;
  credentialBindingId: string;
  vendor: 'openai' | 'anthropic' | 'antigravity';
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  tokenType?: string;
  scope?: string;
  organizationId?: string;
  accountEmail?: string;
  subscriptionType?: string;
  subscriptionDisplayName?: string;
  antigravityProject?: string;
  antigravityTierId?: string;
  antigravityTierName?: string;
  antigravityClientId?: string;
  accessTokenReceivedAt?: string;
  accessTokenSource?: string;
  lastRefreshAt?: string;
}

export interface PlatformCredentialMirrorUpdateAck {
  type: 'platform.credential_mirror_update_ack';
  requestId: string;
  credentialBindingId: string;
  ok: boolean;
  errorCode?: string;
  errorMessage?: string;
}

export interface PlatformCredentialRefreshHint {
  type: 'platform.credential_refresh_hint';
  credentialBindingId: string;
  vendor: 'openai' | 'anthropic';
  refreshedAt: string;
  expiresAt?: number;
}

export interface PlatformUpgradeAvailable {
  type: 'platform.upgrade_available';
  rolloutId?: string;
  version: string;
  hashes: Record<string, string>;
  urgent: boolean;
}

export interface PlatformProviderReady {
  type: 'platform.ready';
  nodeId: string;
  transport?: {
    officialExitDataProtocol: OfficialExitDataProtocol;
    officialExitEarlyDataProtocol?: OfficialExitEarlyDataProtocol;
    flowControl?: 'credit_v1';
    initialWindowBytes?: number;
    maxBinaryFrameBytes?: number;
    bulkTransfer?: {
      initialWindowBytes: number;
      connectionQueueBudgetBytes: number;
      channelBudget?: OfficialExitBulkChannelBudget;
    };
  };
  credentialDataChannels?: PlatformCredentialDataChannelPlan;
}

export interface PlatformCredentialDataChannelPlan {
  protocolVersion: 1;
  epochId: string;
  revision: number;
  connectionToken: string;
  credentialBindingIds: string[];
  mode?: 'persistent' | 'on_demand';
  maxLiveChannels?: number;
  idleTimeoutMs?: number;
}

export interface PlatformCredentialDataChannelOpen {
  type: 'platform.credential_data_channel_open';
  nodeId: string;
  credentialBindingId: string;
  epochId: string;
}

export interface ProviderCredentialDataChannelIdle {
  type: 'provider.credential_data_channel_idle';
  nodeId: string;
  credentialBindingId: string;
  epochId: string;
}

// Sent on the credential socket; the node keeps serving until Platform closes it.
export interface ProviderCredentialDataChannelIdleRequest {
  type: 'provider.credential_data_channel_idle_request';
  nodeId: string;
  credentialBindingId: string;
  epochId: string;
}

export interface PlatformCredentialDataChannelReady {
  type: 'platform.credential_data_channel_ready';
  supportsIdleRetirement?: boolean;
  protocolVersion: 1;
  nodeId: string;
  credentialBindingId: string;
  epochId: string;
  revision: number;
}

export interface PlatformCredentialDataChannelsUpdated {
  type: 'platform.credential_data_channels_updated';
  nodeId: string;
  plan: PlatformCredentialDataChannelPlan;
}

export interface ProviderCredentialDataChannelReady {
  type: 'provider.credential_data_channel_ready';
  nodeId: string;
  credentialBindingId: string;
  epochId: string;
  revision: number;
}

export interface ProviderCredentialDataChannelsApplied {
  type: 'provider.credential_data_channels_applied';
  nodeId: string;
  epochId: string;
  revision: number;
}

export interface ProviderCredentialDataChannelsResyncRequested {
  type: 'provider.credential_data_channels_resync_requested';
  nodeId: string;
  epochId?: string;
}

export interface PlatformDrainAck {
  type: 'platform.drain_ack';
  requestId: string;
  nodeId: string;
}

/** Runs the console's Antigravity browser authorization for a Platform dashboard start. */
export interface PlatformAntigravityBrowserAuthStart {
  type: 'platform.antigravity_browser_auth_start';
  protocolVersion: AntigravityBrowserAuthControlProtocolVersion;
  requestId: string;
  nodeId: string;
}

export interface ProviderAntigravityBrowserAuthStarted {
  type: 'provider.antigravity_browser_auth_started';
  protocolVersion: AntigravityBrowserAuthControlProtocolVersion;
  requestId: string;
  nodeId: string;
  flowId: string;
}

/** Listening or the callback failed; flowId is absent when no flow was created. */
export interface ProviderAntigravityBrowserAuthFailed {
  type: 'provider.antigravity_browser_auth_failed';
  protocolVersion: AntigravityBrowserAuthControlProtocolVersion;
  requestId: string;
  nodeId: string;
  flowId?: string;
  errorCode: string;
  message?: string;
}

// Only the fields the node actually consumes to open and bound the relay socket.
// Platform may send additional routing/policy fields; they are ignored here and
// deliberately not declared, to keep Platform-internal vocabulary out of the
// public node.
export interface OfficialExitOpenRequest {
  type: 'official_exit.open';
  sessionId: string;
  routeMode: 'official_exit';
  providerId: string;
  nodeId: string;
  credentialBindingId: string;
  targetHost: string;
  targetPort: number;
  deadlineMs: number;
  /**
   * How long Platform waits for open_response before abandoning the open;
   * omitted by older Platforms. Bounds the node's vendor connect so a failed
   * connect is reported with its real reason instead of a Platform open timeout.
   */
  openTimeoutMs?: number;
  /** Post-connect upstream socket inactivity timeout; omitted by older Platforms. */
  socketIdleTimeoutMs?: number;
  /** Tunnel ownership contract; omitted by older Platforms and defaults to request_v1. */
  lifecycleProtocol?: OfficialExitLifecycleProtocol;
  maxBytesIn?: number;
  maxBytesOut?: number;
  dataProtocol?: OfficialExitDataProtocol;
  earlyDataProtocol?: OfficialExitEarlyDataProtocol;
  trafficClass?: OfficialExitTrafficClass;
  initialWindowBytes?: number;
}

export interface OfficialExitOpenResponse {
  type: 'official_exit.open_response';
  sessionId: string;
  accepted: boolean;
  reasonCode?: string;
  transportDiagnostic?: OfficialExitTransportDiagnostic;
}

export interface OfficialExitTransportDiagnostic {
  version: 1;
  stage: 'connect' | 'socket';
  outcome: 'connected' | 'failed' | 'closed';
  reasonCode?: string;
  addressFamily?: 'ipv4' | 'ipv6';
  remoteAddress?: string;
  connectMs?: number;
  /** Time from connect start until DNS resolved; absent if resolution never finished. */
  dnsMs?: number;
  /** Time from DNS resolved until TCP connected (all attempts); connected outcome only. */
  tcpConnectMs?: number;
  /** Number of resolved addresses returned by DNS. */
  resolvedAddressCount?: number;
  /** TCP connection attempts started (happy-eyeballs may try several addresses). */
  connectAttempts?: number;
  /** Budget the node applied to DNS + TCP connect. */
  connectTimeoutMs?: number;
  elapsedMs?: number;
  bytesFromUpstream?: number;
  bytesToUpstream?: number;
  dataProtocol?: OfficialExitDataProtocol;
  webSocketBytesFromPlatform?: number;
  webSocketBytesToPlatform?: number;
  backpressureCount?: number;
  peakBufferedBytes?: number;
  earlyDataBytes?: number;
  lifecycleProtocol?: OfficialExitLifecycleProtocol;
}

export interface OfficialExitDataFrame {
  type: 'official_exit.data';
  sessionId: string;
  seq: number;
  payloadBase64: string;
}

export interface OfficialExitClose {
  type: 'official_exit.close';
  sessionId: string;
  reasonCode?: string;
  transportDiagnostic?: OfficialExitTransportDiagnostic;
}

export interface OfficialExitError {
  type: 'official_exit.error';
  sessionId: string;
  errorCode: string;
  errorMessage?: string;
  retryable?: boolean;
  transportDiagnostic?: OfficialExitTransportDiagnostic;
}

export type ProviderToPlatformMessage =
  | ProviderHello
  | ProviderHeartbeat
  | ProviderUpgradeStatus
  | ProviderDrainNotice
  | ProviderCredentialMirrorUpdate
  | ProviderCredentialDataChannelIdle
  | ProviderCredentialDataChannelIdleRequest
  | ProviderAntigravityBrowserAuthStarted
  | ProviderAntigravityBrowserAuthFailed
  | ProviderCursorAuthStarted
  | ProviderCursorAuthCompleted
  | ProviderCursorAuthFailed
  | OfficialExitOpenResponse
  | OfficialExitDataFrame
  | OfficialExitClose
  | OfficialExitError;
export type PlatformToProviderMessage =
  | PlatformProviderReady
  | PlatformDrainAck
  | PlatformCredentialMirrorUpdateAck
  | PlatformCredentialDataChannelOpen
  | PlatformCredentialRefreshHint
  | PlatformUpgradeAvailable
  | PlatformAntigravityBrowserAuthStart
  | PlatformCursorAuthStart
  | PlatformCursorAuthCancel
  | OfficialExitOpenRequest
  | OfficialExitDataFrame
  | OfficialExitClose;

export function providerCapabilityRouteMode(capability: ProviderNodeCapability): ProviderRouteMode {
  if (capability.routeMode) return capability.routeMode;
  if ('vendor' in capability && capability.vendor === 'mock') return 'dev_mock';
  return 'dev_compatible';
}
