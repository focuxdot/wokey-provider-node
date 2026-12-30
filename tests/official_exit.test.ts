import { describe, expect, it, vi } from 'vitest';
import dns from 'node:dns';
import { createServer, Socket } from 'node:net';
import {
  decodeOfficialExitBinaryFrame,
  encodeOfficialExitBinaryData,
  encodeOfficialExitBinaryWindowUpdate,
} from '../src/shared/official-exit-binary.js';
import {
  DEFAULT_OFFICIAL_EXIT_ALLOWED_HOSTS,
  OFFICIAL_EXIT_EARLY_DATA_MAX_BYTES,
  OFFICIAL_EXIT_VENDOR_CONFIGS,
  ProviderOfficialExitTunnelManager,
  type ProviderOfficialExitSendOptions,
  classifyConnectError,
  classifySocketError,
  isOfficialExitHostAllowed,
  officialExitAddressAttemptTimeoutMs,
  officialExitConnectTimeoutMs,
  officialExitSocketIdleTimeoutMs,
  parseOfficialExitAllowlist,
} from '../src/provider-node/official-exit.js';
import type { ProviderNodeConfig } from '../src/provider-node/config.js';
import type { OfficialExitOpenRequest } from '../src/shared/protocol.js';

function networkError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}

describe('official-exit transport error classification', () => {
  it('uses connect-stage errors only before TCP connect', () => {
    expect(classifyConnectError(networkError('ENOTFOUND'))).toBe('official_exit_dns_failed');
    expect(classifyConnectError(networkError('EAI_AGAIN'))).toBe('official_exit_dns_failed');
    expect(classifyConnectError(networkError('ECONNREFUSED'))).toBe('official_exit_connect_refused');
    expect(classifyConnectError(networkError('ETIMEDOUT'))).toBe('official_exit_connect_timeout');
    expect(classifyConnectError(networkError('ENETUNREACH'))).toBe('official_exit_connect_failed');
  });

  it('classifies a failed happy-eyeballs connect by its attempts, not only the first code', () => {
    const aggregate = (...codes: string[]) => Object.assign(
      new AggregateError(codes.map(networkError), 'connect failed'),
      { code: codes[0] },
    );
    // IPv4 attempt abandoned by the attempt timer, then IPv6 has no route.
    expect(classifyConnectError(aggregate('ETIMEDOUT', 'ENETUNREACH'))).toBe('official_exit_connect_timeout');
    expect(classifyConnectError(aggregate('ENETUNREACH', 'ETIMEDOUT'))).toBe('official_exit_connect_timeout');
    expect(classifyConnectError(aggregate('ETIMEDOUT', 'ECONNREFUSED'))).toBe('official_exit_connect_refused');
    expect(classifyConnectError(aggregate('ENETUNREACH', 'EHOSTUNREACH'))).toBe('official_exit_connect_failed');
  });

  it('uses socket-stage errors after TCP connect', () => {
    expect(classifySocketError(networkError('ETIMEDOUT'))).toBe('official_exit_socket_timeout');
    expect(classifySocketError(networkError('ECONNRESET'))).toBe('official_exit_socket_reset');
    expect(classifySocketError(networkError('EPIPE'))).toBe('official_exit_socket_broken_pipe');
    expect(classifySocketError(networkError('ENETDOWN'))).toBe('official_exit_socket_failed');
  });
});

describe('official-exit connect deadline', () => {
  it('bounds connect by the Platform open wait, not the whole request deadline', () => {
    expect(officialExitConnectTimeoutMs(300_000, 15_000)).toBe(12_000);
    expect(officialExitConnectTimeoutMs(1_800_000, 15_000)).toBe(12_000);
    expect(officialExitConnectTimeoutMs(300_000, 60_000)).toBe(57_000);
  });

  it('assumes the legacy 15-second Platform open wait when openTimeoutMs is absent or invalid', () => {
    expect(officialExitConnectTimeoutMs(300_000)).toBe(12_000);
    expect(officialExitConnectTimeoutMs(1_800_000, undefined)).toBe(12_000);
    expect(officialExitConnectTimeoutMs(300_000, Number.NaN)).toBe(12_000);
    expect(officialExitConnectTimeoutMs(300_000, 0)).toBe(12_000);
  });

  it('never exceeds the request deadline and uses a proportional margin for short budgets', () => {
    expect(officialExitConnectTimeoutMs(5_000)).toBe(4_000);
    expect(officialExitConnectTimeoutMs(5_000, 15_000)).toBe(4_000);
    expect(officialExitConnectTimeoutMs(1_000, 500)).toBe(400);
    expect(officialExitConnectTimeoutMs(Number.NaN)).toBe(800);
  });

  it('gives each happy-eyeballs address room for one SYN retransmit within the connect budget', () => {
    expect(officialExitAddressAttemptTimeoutMs(12_000)).toBe(2_000);
    expect(officialExitAddressAttemptTimeoutMs(4_500)).toBe(1_500);
    expect(officialExitAddressAttemptTimeoutMs(200)).toBe(250);
  });

  it('keeps connect and post-connect idle budgets independent', () => {
    expect(officialExitConnectTimeoutMs(300_000, 15_000)).toBe(12_000);
    expect(officialExitSocketIdleTimeoutMs(300_000, 1_800_000)).toBe(1_800_000);
  });

  it('falls back to the legacy deadline for older Platform messages', () => {
    expect(officialExitSocketIdleTimeoutMs(300_000, undefined)).toBe(300_000);
    expect(officialExitSocketIdleTimeoutMs(300_000, Number.NaN)).toBe(300_000);
  });
});

describe('parseOfficialExitAllowlist', () => {
  it('returns the official vendor default list for unset or blank input', () => {
    expect(parseOfficialExitAllowlist(undefined)).toEqual([...DEFAULT_OFFICIAL_EXIT_ALLOWED_HOSTS]);
    expect(parseOfficialExitAllowlist('')).toEqual([...DEFAULT_OFFICIAL_EXIT_ALLOWED_HOSTS]);
    expect(parseOfficialExitAllowlist('  ,  ')).toEqual([...DEFAULT_OFFICIAL_EXIT_ALLOWED_HOSTS]);
  });

  it('splits, trims, and lowercases comma-separated hosts', () => {
    expect(parseOfficialExitAllowlist(' api.OpenAI.com , .anthropic.com. '))
      .toEqual(['api.openai.com', '.anthropic.com']);
  });
});

describe('official-exit vendor defaults', () => {
  it('keeps the supported vendor list in the public node repo', () => {
    expect(OFFICIAL_EXIT_VENDOR_CONFIGS.map((vendor) => vendor.id)).toEqual([
      'openai',
      'anthropic',
      'qwen',
      'zhipu',
      'moonshot',
      'minimax',
      'xiaomi',
      'deepseek',
      'ollama',
      'google',
      'antigravity',
      'workbuddy',
      'xai',
      'jimeng',
      'cursor',
      'volcengine',
      'opencode',
      'devin',
      'vertex',
      'openrouter',
      'azure',
    ]);
  });

  it('derives the default allowlist from supported official vendor hosts', () => {
    const configuredHosts = OFFICIAL_EXIT_VENDOR_CONFIGS.flatMap((vendor) => vendor.allowedHosts);
    expect(DEFAULT_OFFICIAL_EXIT_ALLOWED_HOSTS).toEqual([...new Set(configuredHosts)]);
    const antigravity = OFFICIAL_EXIT_VENDOR_CONFIGS.find((vendor) => vendor.id === 'antigravity');
    expect(antigravity?.allowedHosts).toContain('www.googleapis.com');
    const workbuddy = OFFICIAL_EXIT_VENDOR_CONFIGS.find((vendor) => vendor.id === 'workbuddy');
    expect(workbuddy?.allowedHosts).toEqual(['www.workbuddy.cn', 'www.workbuddy.ai']);
  });
});

describe('isOfficialExitHostAllowed', () => {
  it('allows only official vendor hosts by default', () => {
    const defaults = parseOfficialExitAllowlist(undefined);
    for (const host of DEFAULT_OFFICIAL_EXIT_ALLOWED_HOSTS) {
      expect(isOfficialExitHostAllowed(host, defaults)).toBe(true);
    }
    expect(isOfficialExitHostAllowed('www.workbuddy.cn', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('www.workbuddy.ai', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('workbuddy.ai', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('api.workbuddy.ai', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('www.workbuddy.ai.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('chatgpt.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('claude.ai', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('accounts.claude.ai', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('notclaude.ai', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('claude.ai.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('cli-chat-proxy.grok.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('grok.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('ollama.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('opencode.ai', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('api.opencode.ai', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('opencode.ai.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('api.ollama.com', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('ollama.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('future-api.grok.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('notgrok.com', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('grok.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('cursorvm.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('pod-1340.us10.cursorvm.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('notcursorvm.com', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('cursorvm.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('bytetsd-router.byted.org', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('imagex.bytedanceapi.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('jimeng.jianying.com', defaults)).toBe(true);
    // Deliberately allow future official subdomains without a Node rebuild.
    expect(isOfficialExitHostAllowed('future-service.byted.org', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('future-service.bytedanceapi.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('future-api.jianying.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('byted.org', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('bytedanceapi.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('jianying.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('v9-artist.vlabvod.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('tos-d-x-lf.snssdk.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('tos-lq-x.bytedancevod.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('p3-sign.doubao-static.com.byteimg.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('open.douyin.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('api.douyin.com', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('open.douyin.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('dreamina.capcut.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('mweb-api-sg.capcut.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('commerce-api-sg.capcut.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('dreamina-api.us.capcut.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('commerce.us.capcut.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('login.us.capcut.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('imagex-normal-sg.capcutapi.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('vod-normal-sg.capcutapi.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('imagex16-normal-us-ttp.capcutapi.us', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('vod16-normal-us-ttp.capcutapi.us', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('tos-useast5-16.capcutcdn-us.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('tos-sg-16.capcutcdn.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('p16-dreamina-sign-sg.ibyteimg.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('lf16-beecdn.ibytedtos.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('vod.byteplusapi.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('upload.byteoversea.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('v16.bytevcloudapi.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('tos-mya2lq.vodupload.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('tos-d-x-lf.douyin.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('tos-my319-share.tiktokcdn.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('aicode.googleapis.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('generativelanguage.googleapis.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('storage.googleapis.com', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('my-resource.openai.azure.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('my-resource.cognitiveservices.azure.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('my-project.services.ai.azure.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('azure.com', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('my-resource.blob.core.windows.net', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('openai.azure.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('capcut.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('capcutapi.us.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('ibyteimg.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('jimeng.jianying.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('notbyted.org', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('notbytedanceapi.com', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('bytedanceapi.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('vlabvod.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('snssdk.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('bytedancevod.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('vodupload.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('tos-d-x-lf.douyin.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('tiktokcdn.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('byteimg.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('api.kimi.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('api2.cursor.sh', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('agentn.api5.cursor.sh', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('cursor.sh.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('future.cursor.sh', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('ark.cn-beijing.volces.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('open.volcengineapi.com', defaults)).toBe(true);
    // Exact hosts only: neither the registrable domain nor another region is
    // in scope, and the suffix-lookalike must not match.
    expect(isOfficialExitHostAllowed('volces.com', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('ark.cn-shanghai.volces.com', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('ark.cn-beijing.volces.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('volcengineapi.com', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('dashscope-us.aliyuncs.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('token-plan.cn-beijing.maas.aliyuncs.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('aliyuncs.com', defaults)).toBe(true);
    expect(isOfficialExitHostAllowed('aliyuncs.com.evil.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('anything.example', defaults)).toBe(false);
    expect(isOfficialExitHostAllowed('127.0.0.1', defaults)).toBe(false);
  });

  it('does not allow unrestricted egress with "*"', () => {
    expect(isOfficialExitHostAllowed('anything.example', parseOfficialExitAllowlist('*'))).toBe(false);
    expect(isOfficialExitHostAllowed('127.0.0.1', parseOfficialExitAllowlist('*'))).toBe(false);
  });

  it('matches exact hosts case-insensitively', () => {
    expect(isOfficialExitHostAllowed('api.anthropic.com', ['api.anthropic.com'])).toBe(true);
    expect(isOfficialExitHostAllowed('API.Anthropic.com', ['api.anthropic.com'])).toBe(true);
    expect(isOfficialExitHostAllowed('evil.example', ['api.anthropic.com'])).toBe(false);
  });

  it('matches a domain and its subdomains for "." and "*." entries', () => {
    for (const entry of ['.openai.com', '*.openai.com']) {
      expect(isOfficialExitHostAllowed('openai.com', [entry])).toBe(true);
      expect(isOfficialExitHostAllowed('api.openai.com', [entry])).toBe(true);
      expect(isOfficialExitHostAllowed('auth.openai.com', [entry])).toBe(true);
      expect(isOfficialExitHostAllowed('notopenai.com', [entry])).toBe(false);
      expect(isOfficialExitHostAllowed('openai.com.evil.example', [entry])).toBe(false);
    }
  });

  it('denies an empty host when the allowlist is non-empty', () => {
    expect(isOfficialExitHostAllowed('', ['api.anthropic.com'])).toBe(false);
  });

  it('matches when the allowlist entry is not pre-lowercased', () => {
    expect(isOfficialExitHostAllowed('api.anthropic.com', ['API.Anthropic.com'])).toBe(true);
    expect(isOfficialExitHostAllowed('api.openai.com', ['.OpenAI.com'])).toBe(true);
  });

  it('treats a trailing-dot FQDN as equivalent to its relative form', () => {
    expect(isOfficialExitHostAllowed('api.anthropic.com.', ['api.anthropic.com'])).toBe(true);
    expect(isOfficialExitHostAllowed('api.openai.com.', ['.openai.com'])).toBe(true);
    expect(isOfficialExitHostAllowed('api.openai.com', ['api.openai.com.'])).toBe(true);
    expect(isOfficialExitHostAllowed('api.openai.com', ['.openai.com.'])).toBe(true);
  });
});

describe('ProviderOfficialExitTunnelManager egress allowlist', () => {
  const config = {
    providerId: 'prov_1',
    nodeId: 'node_1',
    officialExit: { enabled: true },
  } as unknown as ProviderNodeConfig;

  function openRequest(targetHost: string, targetPort = 443): OfficialExitOpenRequest {
    return {
      type: 'official_exit.open',
      sessionId: 'sess_1',
      routeMode: 'official_exit',
      providerId: 'prov_1',
      nodeId: 'node_1',
      targetHost,
      targetPort,
      deadlineMs: 5_000,
    };
  }

  it('rejects a disallowed host without opening a socket', async () => {
    const sent: Array<Record<string, unknown>> = [];
    const manager = new ProviderOfficialExitTunnelManager(
      () => config,
      (message) => sent.push(message as Record<string, unknown>),
      ['api.anthropic.com'],
    );

    await manager.handleMessage(openRequest('evil.example'));

    expect(sent).toEqual([
      {
        type: 'official_exit.open_response',
        sessionId: 'sess_1',
        accepted: false,
        reasonCode: 'official_exit_vendor_not_allowed',
      },
    ]);
    expect(manager.activeSessionCount()).toBe(0);
  });

  it('reports bounded TCP connection and byte diagnostics on existing frames', async () => {
    const upstream = createServer((socket) => {
      socket.write('hello');
      socket.end();
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('missing test server address');
    const sent: Array<Record<string, unknown>> = [];
    const manager = new ProviderOfficialExitTunnelManager(
      () => config,
      (message) => sent.push(message as unknown as Record<string, unknown>),
      ['127.0.0.1'],
    );

    await manager.handleMessage(openRequest('127.0.0.1', address.port));
    await new Promise((resolve) => setTimeout(resolve, 20));
    upstream.close();

    expect(sent[0]).toMatchObject({
      type: 'official_exit.open_response',
      accepted: true,
      transportDiagnostic: {
        version: 1,
        stage: 'socket',
        outcome: 'connected',
        addressFamily: 'ipv4',
      },
    });
    expect(sent.find((message) => message.type === 'official_exit.close')).toMatchObject({
      transportDiagnostic: {
        version: 1,
        stage: 'socket',
        outcome: 'closed',
        bytesFromUpstream: 5,
        bytesToUpstream: 0,
      },
    });
  });

  it('splits connect time into DNS and TCP phases', async () => {
    const upstream = createServer((socket) => socket.end());
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('missing test server address');
    const lookup = vi.spyOn(dns, 'lookup').mockImplementation(((
      _host: string,
      options: { all?: boolean },
      callback: (...args: unknown[]) => void,
    ) => {
      setTimeout(() => {
        if (options?.all) callback(null, [{ address: '127.0.0.1', family: 4 }]);
        else callback(null, '127.0.0.1', 4);
      }, 30);
    }) as unknown as typeof dns.lookup);
    const sent: Array<Record<string, unknown>> = [];
    const manager = new ProviderOfficialExitTunnelManager(
      () => config,
      (message) => sent.push(message as unknown as Record<string, unknown>),
      ['vendor.test'],
    );

    try {
      await manager.handleMessage({ ...openRequest('vendor.test', address.port), deadlineMs: 300_000, openTimeoutMs: 15_000 });
    } finally {
      lookup.mockRestore();
      upstream.close();
    }

    const diagnostic = (sent[0] as { transportDiagnostic: Record<string, number> }).transportDiagnostic;
    expect(sent[0]).toMatchObject({ type: 'official_exit.open_response', accepted: true });
    expect(diagnostic).toMatchObject({
      outcome: 'connected',
      remoteAddress: '127.0.0.1',
      addressFamily: 'ipv4',
      resolvedAddressCount: 1,
      connectTimeoutMs: 12_000,
    });
    expect(diagnostic.dnsMs).toBeGreaterThanOrEqual(25);
    expect(diagnostic.tcpConnectMs).toBeGreaterThanOrEqual(0);
    expect(diagnostic.dnsMs + diagnostic.tcpConnectMs).toBe(diagnostic.connectMs);
  });

  it('reports connect_timeout within the Platform open wait when DNS never resolves', async () => {
    const lookup = vi.spyOn(dns, 'lookup').mockImplementation((() => undefined) as unknown as typeof dns.lookup);
    const sent: Array<Record<string, unknown>> = [];
    const manager = new ProviderOfficialExitTunnelManager(
      () => config,
      (message) => sent.push(message as unknown as Record<string, unknown>),
      ['vendor.test'],
    );

    const started = Date.now();
    try {
      await manager.handleMessage({ ...openRequest('vendor.test'), deadlineMs: 300_000, openTimeoutMs: 250 });
    } finally {
      lookup.mockRestore();
    }

    expect(Date.now() - started).toBeLessThan(2_000);
    expect(sent).toEqual([
      expect.objectContaining({
        type: 'official_exit.open_response',
        accepted: false,
        reasonCode: 'official_exit_connect_timeout',
        transportDiagnostic: expect.objectContaining({
          stage: 'connect',
          outcome: 'failed',
          connectTimeoutMs: 200,
        }),
      }),
    ]);
    const diagnostic = (sent[0] as { transportDiagnostic: Record<string, unknown> }).transportDiagnostic;
    expect(diagnostic.dnsMs).toBeUndefined();
    expect(diagnostic.connectAttempts).toBeUndefined();
    expect(manager.activeSessionCount()).toBe(0);
  });

  it('moves binary-v1 bytes losslessly in both directions and returns credit', async () => {
    let upstreamReceived = Buffer.alloc(0);
    const upstream = createServer((socket) => {
      socket.on('data', (chunk) => {
        upstreamReceived = Buffer.concat([upstreamReceived, chunk]);
        socket.write(Buffer.from([0x00, 0xff, 0x41]));
        socket.end();
      });
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('missing test server address');
    const sent: Array<Record<string, unknown> | Buffer> = [];
    const manager = new ProviderOfficialExitTunnelManager(
      () => config,
      (message) => sent.push(message),
      ['127.0.0.1'],
    );
    manager.setNegotiatedDataProtocol('binary_v1');

    await manager.handleMessage({
      ...openRequest('127.0.0.1', address.port),
      dataProtocol: 'binary_v1',
    });
    const inbound = encodeOfficialExitBinaryData('sess_1', 0, Buffer.from([0x10, 0x00, 0xfe]));
    manager.handleBinaryFrame(decodeOfficialExitBinaryFrame(inbound), inbound.byteLength);
    await new Promise((resolve) => setTimeout(resolve, 30));
    upstream.close();

    expect(upstreamReceived).toEqual(Buffer.from([0x10, 0x00, 0xfe]));
    const binaryFrames = sent.filter(Buffer.isBuffer).map((frame) => decodeOfficialExitBinaryFrame(frame));
    expect(binaryFrames).toContainEqual({
      kind: 'window_update',
      sessionId: 'sess_1',
      creditBytes: 3,
    });
    expect(binaryFrames).toContainEqual({
      kind: 'data',
      sessionId: 'sess_1',
      seq: 0,
      payload: Buffer.from([0x00, 0xff, 0x41]),
    });
    expect(sent.find((message) => !Buffer.isBuffer(message) && message.type === 'official_exit.close')).toMatchObject({
      transportDiagnostic: {
        dataProtocol: 'binary_v1',
        bytesFromUpstream: 3,
        bytesToUpstream: 3,
        webSocketBytesFromPlatform: inbound.byteLength,
      },
    });
  });

  it('routes negotiated bulk frames through the shared socket with a 1 MiB window', async () => {
    const upstream = createServer((socket) => {
      socket.write('bulk-response');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('missing test server address');
    const sent: Array<{ message: Record<string, unknown> | Buffer; options?: ProviderOfficialExitSendOptions }> = [];
    const manager = new ProviderOfficialExitTunnelManager(
      () => config,
      (message, options) => {
        sent.push({ message, options });
      },
      ['127.0.0.1'],
    );
    manager.setNegotiatedDataProtocol('binary_v1');
    manager.setNegotiatedBulkTransfer({
      bulkInitialWindowBytes: 1024 * 1024,
    });

    await manager.handleMessage({
      ...openRequest('127.0.0.1', address.port),
      dataProtocol: 'binary_v1',
      trafficClass: 'bulk',
      initialWindowBytes: 1024 * 1024,
    });
    await new Promise((resolve) => setTimeout(resolve, 20));

    const bulkFrame = sent.find((entry) => Buffer.isBuffer(entry.message));
    expect(bulkFrame?.options).toMatchObject({
      lane: 'bulk',
      sessionId: 'sess_1',
    });
    expect(bulkFrame?.options).not.toHaveProperty('dataChannel');
    expect(decodeOfficialExitBinaryFrame(bulkFrame?.message as Buffer)).toMatchObject({
      kind: 'data',
      sessionId: 'sess_1',
      payload: Buffer.from('bulk-response'),
    });

    manager.closeAll('test_complete');
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });

  it('buffers one bounded binary-v1 prefix until TCP connects, then flushes it before open completes', async () => {
    let upstreamReceived = Buffer.alloc(0);
    const upstream = createServer((socket) => {
      socket.on('data', (chunk) => {
        upstreamReceived = Buffer.concat([upstreamReceived, chunk]);
      });
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('missing test server address');
    const sent: Array<Record<string, unknown> | Buffer> = [];
    const manager = new ProviderOfficialExitTunnelManager(
      () => config,
      (message) => sent.push(message),
      ['127.0.0.1'],
    );
    manager.setNegotiatedDataProtocol('binary_v1');
    manager.setNegotiatedEarlyDataProtocol('buffered_v1');

    const opening = manager.handleMessage({
      ...openRequest('127.0.0.1', address.port),
      dataProtocol: 'binary_v1',
      earlyDataProtocol: 'buffered_v1',
    });
    const clientHello = Buffer.from('client-hello');
    const earlyFrame = encodeOfficialExitBinaryData('sess_1', 0, clientHello);
    manager.handleBinaryFrame(decodeOfficialExitBinaryFrame(earlyFrame), earlyFrame.byteLength);

    expect(sent).toHaveLength(0);
    await opening;
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(upstreamReceived).toEqual(clientHello);
    expect(sent[0]).toMatchObject({
      type: 'official_exit.open_response',
      accepted: true,
      transportDiagnostic: {
        earlyDataBytes: clientHello.byteLength,
        bytesToUpstream: clientHello.byteLength,
      },
    });
    expect(sent.filter(Buffer.isBuffer).map((frame) => decodeOfficialExitBinaryFrame(frame))).toContainEqual({
      kind: 'window_update',
      sessionId: 'sess_1',
      creditBytes: clientHello.byteLength,
    });

    manager.closeAll('test_complete');
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });

  it('rejects unnegotiated or oversized pre-connect data without forwarding it', async () => {
    const manager = new ProviderOfficialExitTunnelManager(
      () => config,
      () => undefined,
      ['127.0.0.1'],
    );
    manager.setNegotiatedDataProtocol('binary_v1');

    await manager.handleMessage({
      ...openRequest('127.0.0.1', 9),
      dataProtocol: 'binary_v1',
      earlyDataProtocol: 'buffered_v1',
    });
    expect(manager.activeSessionCount()).toBe(0);

    const sent: Array<Record<string, unknown> | Buffer> = [];
    const upstream = createServer();
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('missing test server address');
    const bounded = new ProviderOfficialExitTunnelManager(
      () => config,
      (message) => sent.push(message),
      ['127.0.0.1'],
    );
    bounded.setNegotiatedDataProtocol('binary_v1');
    bounded.setNegotiatedEarlyDataProtocol('buffered_v1');
    const opening = bounded.handleMessage({
      ...openRequest('127.0.0.1', address.port),
      dataProtocol: 'binary_v1',
      earlyDataProtocol: 'buffered_v1',
    });
    const full = encodeOfficialExitBinaryData(
      'sess_1',
      0,
      Buffer.alloc(OFFICIAL_EXIT_EARLY_DATA_MAX_BYTES),
    );
    bounded.handleBinaryFrame(decodeOfficialExitBinaryFrame(full), full.byteLength);
    const overflow = encodeOfficialExitBinaryData('sess_1', 1, Buffer.from([1]));
    bounded.handleBinaryFrame(decodeOfficialExitBinaryFrame(overflow), overflow.byteLength);
    await opening;

    expect(sent.find((message) => !Buffer.isBuffer(message) && message.type === 'official_exit.error'))
      .toMatchObject({ errorCode: 'official_exit_early_data_exceeded' });
    expect(bounded.activeSessionCount()).toBe(0);
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });

  it('keeps upstream and platform-input backpressure timers independent', () => {
    vi.useFakeTimers();
    try {
      const manager = new ProviderOfficialExitTunnelManager(
        () => config,
        () => undefined,
        ['127.0.0.1'],
      );
      const session = {
        closed: false,
      } as Record<string, unknown>;
      const internals = manager as unknown as {
        startUpstreamBackpressureTimeout: (sessionId: string, value: Record<string, unknown>) => void;
        startPlatformInputBackpressureTimeout: (sessionId: string, value: Record<string, unknown>) => void;
        clearPlatformInputBackpressureTimeout: (value: Record<string, unknown>) => void;
        clearUpstreamBackpressureTimeout: (value: Record<string, unknown>) => void;
      };

      internals.startUpstreamBackpressureTimeout('sess_timer', session);
      internals.startPlatformInputBackpressureTimeout('sess_timer', session);
      internals.clearPlatformInputBackpressureTimeout(session);

      expect(session.upstreamBackpressureTimer).toBeDefined();
      expect(session.platformInputBackpressureTimer).toBeUndefined();
      internals.clearUpstreamBackpressureTimeout(session);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps one upstream drain listener across repeated binary backpressure cycles', () => {
    vi.useFakeTimers();
    try {
      const manager = new ProviderOfficialExitTunnelManager(
        () => config,
        () => undefined,
        ['127.0.0.1'],
      );
      const socket = new Socket();
      socket.write = vi.fn(() => false) as unknown as typeof socket.write;
      const session = {
        socket,
        closed: false,
        platformInputBlocked: false,
        backpressureCount: 0,
        bytesOut: 0,
        webSocketBytesOut: 0,
      } as Record<string, unknown>;
      const internals = manager as unknown as {
        sessions: Map<string, Record<string, unknown>>;
        writeToUpstream: (
          sessionId: string,
          value: Record<string, unknown>,
          payload: Buffer,
          creditBytes: number,
        ) => void;
        closeSession: (
          sessionId: string,
          value: Record<string, unknown>,
          reasonCode: string,
          notifyPlatform: boolean,
        ) => void;
      };
      internals.sessions.set('sess_backpressure', session);

      for (let index = 0; index < 12; index += 1) {
        internals.writeToUpstream('sess_backpressure', session, Buffer.from([index]), 1);
      }

      expect(session.backpressureCount).toBe(12);
      expect(socket.listenerCount('drain')).toBe(1);
      expect(session.upstreamDrainHandler).toBeTypeOf('function');
      expect(session.platformInputBackpressureTimer).toBeDefined();

      socket.emit('drain');

      expect(socket.listenerCount('drain')).toBe(0);
      expect(session.upstreamDrainHandler).toBeUndefined();
      expect(session.platformInputBackpressureTimer).toBeUndefined();

      internals.writeToUpstream('sess_backpressure', session, Buffer.from([13]), 1);
      expect(socket.listenerCount('drain')).toBe(1);
      internals.closeSession('sess_backpressure', session, 'test_complete', false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shares the drain listener with blocked Platform input and removes it on close', () => {
    vi.useFakeTimers();
    try {
      const inputBackpressure: boolean[] = [];
      const manager = new ProviderOfficialExitTunnelManager(
        () => config,
        () => undefined,
        ['127.0.0.1'],
        {
          setPlatformInputBackpressure: (_sessionId, blocked) => inputBackpressure.push(blocked),
        },
      );
      const socket = new Socket();
      socket.write = vi.fn(() => false) as unknown as typeof socket.write;
      const session = {
        socket,
        closed: false,
        platformInputBlocked: false,
        backpressureCount: 0,
        bytesOut: 0,
        webSocketBytesOut: 0,
      } as Record<string, unknown>;
      const internals = manager as unknown as {
        sessions: Map<string, Record<string, unknown>>;
        writeToUpstream: (
          sessionId: string,
          value: Record<string, unknown>,
          payload: Buffer,
          creditBytes: number,
        ) => void;
        closeSession: (
          sessionId: string,
          value: Record<string, unknown>,
          reasonCode: string,
          notifyPlatform: boolean,
        ) => void;
      };
      internals.sessions.set('sess_blocked', session);

      internals.writeToUpstream('sess_blocked', session, Buffer.from('binary'), 1);
      internals.writeToUpstream('sess_blocked', session, Buffer.from('json'), 0);

      expect(inputBackpressure).toEqual([true]);
      expect(session.platformInputBlocked).toBe(true);
      expect(socket.listenerCount('drain')).toBe(1);

      socket.emit('drain');

      expect(inputBackpressure).toEqual([true, false]);
      expect(session.platformInputBlocked).toBe(false);
      expect(socket.listenerCount('drain')).toBe(0);

      internals.writeToUpstream('sess_blocked', session, Buffer.from('binary-again'), 1);
      expect(socket.listenerCount('drain')).toBe(1);
      internals.closeSession('sess_blocked', session, 'test_complete', false);

      expect(socket.listenerCount('drain')).toBe(0);
      expect(session.upstreamDrainHandler).toBeUndefined();
      expect(internals.sessions.has('sess_blocked')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps persistent tunnels out of logical in-flight and ignores request-sized cumulative byte limits', async () => {
    let upstreamReceived = Buffer.alloc(0);
    const upstream = createServer((socket) => {
      socket.on('data', (chunk) => {
        upstreamReceived = Buffer.concat([upstreamReceived, chunk]);
      });
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('missing test server address');
    const sent: Array<Record<string, unknown> | Buffer> = [];
    const manager = new ProviderOfficialExitTunnelManager(
      () => config,
      (message) => sent.push(message),
      ['127.0.0.1'],
    );
    manager.setNegotiatedDataProtocol('binary_v1');
    manager.setNegotiatedEarlyDataProtocol('buffered_v1');

    await manager.handleMessage({
      ...openRequest('127.0.0.1', address.port),
      dataProtocol: 'binary_v1',
      earlyDataProtocol: 'buffered_v1',
      lifecycleProtocol: 'persistent_tunnel_v1',
      socketIdleTimeoutMs: 1,
      maxBytesIn: 1,
      maxBytesOut: 1,
    });
    const payload = Buffer.from('persistent-bytes');
    const frame = encodeOfficialExitBinaryData('sess_1', 0, payload);
    manager.handleBinaryFrame(decodeOfficialExitBinaryFrame(frame), frame.byteLength);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(upstreamReceived).toEqual(payload);
    expect(manager.activeSessionCount()).toBe(1);
    expect(manager.requestScopedSessionCount()).toBe(0);
    expect(sent[0]).toMatchObject({
      type: 'official_exit.open_response',
      accepted: true,
      transportDiagnostic: { lifecycleProtocol: 'persistent_tunnel_v1' },
    });
    expect(sent.find((message) => !Buffer.isBuffer(message) && message.type === 'official_exit.error')).toBeUndefined();

    manager.closeAll('test_complete');
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });

  it('delivers credit-blocked upstream tail bytes before reporting remote close', async () => {
    // The final chunk straddles the 256 KiB initial window: part of it is sent,
    // the rest waits for credit while FIN has already been read.
    const response = Buffer.alloc(256 * 1024 + 20 * 1024);
    for (let index = 0; index < response.byteLength; index += 1) response[index] = index % 251;
    const firstPartBytes = 250 * 1024;
    const upstream = createServer((socket) => {
      socket.write(response.subarray(0, firstPartBytes));
      setTimeout(() => socket.end(response.subarray(firstPartBytes)), 20);
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('missing test server address');
    const sent: Array<{ message: Record<string, unknown> | Buffer; options?: ProviderOfficialExitSendOptions }> = [];
    const manager = new ProviderOfficialExitTunnelManager(
      () => config,
      (message, options) => {
        sent.push({ message, options });
      },
      ['127.0.0.1'],
    );
    manager.setNegotiatedDataProtocol('binary_v1');

    await manager.handleMessage({
      ...openRequest('127.0.0.1', address.port),
      dataProtocol: 'binary_v1',
    });
    // Upstream has sent everything plus FIN while only the initial 256 KiB window is open.
    await new Promise((resolve) => setTimeout(resolve, 80));
    const closeBeforeCredit = sent.find((entry) => !Buffer.isBuffer(entry.message) && entry.message.type === 'official_exit.close');
    expect(closeBeforeCredit).toBeUndefined();
    expect(manager.activeSessionCount()).toBe(1);

    const credit = encodeOfficialExitBinaryWindowUpdate('sess_1', 1024 * 1024);
    manager.handleBinaryFrame(decodeOfficialExitBinaryFrame(credit), credit.byteLength);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await new Promise<void>((resolve) => upstream.close(() => resolve()));

    const received = Buffer.concat(sent
      .filter((entry): entry is { message: Buffer; options?: ProviderOfficialExitSendOptions } => Buffer.isBuffer(entry.message))
      .map((entry) => decodeOfficialExitBinaryFrame(entry.message))
      .flatMap((frame) => frame.kind === 'data' ? [frame.payload] : []));
    expect(received.equals(response)).toBe(true);
    const closeIndex = sent.findIndex((entry) => !Buffer.isBuffer(entry.message) && entry.message.type === 'official_exit.close');
    const lastDataIndex = sent.findLastIndex((entry) => Buffer.isBuffer(entry.message));
    expect(closeIndex).toBeGreaterThan(lastDataIndex);
    expect(sent[closeIndex]).toMatchObject({
      message: {
        reasonCode: 'official_exit_remote_closed',
        transportDiagnostic: { bytesFromUpstream: response.byteLength },
      },
      // Same lane and session as the data frames, so the scheduler cannot let the
      // close overtake bytes it has not written to the WebSocket yet.
      options: { lane: 'interactive', sessionId: 'sess_1' },
    });
    expect(manager.activeSessionCount()).toBe(0);
  });

  it('requires binary_v1 plus buffered_v1 for persistent lifecycle', async () => {
    const sent: Array<Record<string, unknown>> = [];
    const manager = new ProviderOfficialExitTunnelManager(
      () => config,
      (message) => sent.push(message as Record<string, unknown>),
      ['api.anthropic.com'],
    );

    await manager.handleMessage({
      ...openRequest('api.anthropic.com'),
      lifecycleProtocol: 'persistent_tunnel_v1',
    });

    expect(sent).toContainEqual({
      type: 'official_exit.open_response',
      sessionId: 'sess_1',
      accepted: false,
      reasonCode: 'official_exit_persistent_transport_required',
    });
    expect(manager.activeSessionCount()).toBe(0);
  });
});
