import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

// Regression: `wokey-node uninstall-service --help` used to remove the service
// because the wrappers dispatched on the first argument and ignored the rest.
// Asking for help must never change the machine.

const directories: string[] = [];

afterEach(() => {
  for (const dir of directories.splice(0)) rmSync(dir, { recursive: true, force: true });
});

interface Sandbox {
  dir: string;
  bin: string;
  callLog: string;
}

// Every system tool a service command could reach is replaced by a stub that
// records the call, so any accidental execution shows up in the call log.
const recordedTools = [
  'systemctl',
  'journalctl',
  'loginctl',
  'launchctl',
  'curl',
  'sudo',
  'apt-get',
  'dpkg',
  'dpkg-query',
  'xdg-open',
  'open',
  'node',
];

function sandbox(): Sandbox {
  const dir = mkdtempSync(join(tmpdir(), 'wokey-wrapper-help-'));
  directories.push(dir);
  const bin = join(dir, 'bin');
  mkdirSync(bin, { recursive: true });
  const callLog = join(dir, 'calls.log');
  for (const tool of recordedTools) {
    const stub = join(bin, tool);
    writeFileSync(stub, `#!/bin/sh\nprintf '%s %s\\n' '${tool}' "$*" >> '${callLog}'\nexit 0\n`, 'utf8');
    chmodSync(stub, 0o755);
  }
  return { dir, bin, callLog };
}

function calls(box: Sandbox): string {
  return existsSync(box.callLog) ? readFileSync(box.callLog, 'utf8') : '';
}

function runShellWrapper(wrapperPath: string, box: Sandbox, args: string[]) {
  const home = join(box.dir, 'home');
  return spawnSync('/bin/sh', [wrapperPath, ...args], {
    encoding: 'utf8',
    env: {
      PATH: `${box.bin}${delimiter}/usr/bin${delimiter}/bin`,
      HOME: home,
      PROVIDER_NODE_DATA_DIR: join(home, '.config', 'wokey-provider-node'),
      PROVIDER_NODE_APP_DIR: join(box.dir, 'app'),
      PROVIDER_NODE_INSTALL_DIR: join(box.dir, 'install'),
      PROVIDER_NODE_DOCKER: '0',
    },
  });
}

const helpFlags = ['--help', '-h'];

describe('Linux wrapper help is side-effect free', () => {
  const wrapperPath = new URL('../packaging/linux/provider-node', import.meta.url).pathname;
  const commands: Array<[string, string]> = [
    ['serve', 'serve'],
    ['open', 'open'],
    ['install-service', 'install-service'],
    ['uninstall-service', 'uninstall-service'],
    ['uninstall', 'uninstall [--purge]'],
    ['start', 'restart'],
    ['restart', 'restart'],
    ['update', 'update'],
    ['stop', 'stop'],
    ['status', 'status'],
    ['logs', 'logs'],
    ['version', 'version'],
    ['doctor', 'doctor'],
  ];

  for (const [command, usage] of commands) {
    for (const flag of helpFlags) {
      it(`prints usage for \`${command} ${flag}\` without running it`, () => {
        const box = sandbox();
        const result = runShellWrapper(wrapperPath, box, [command, flag]);
        expect(result.status).toBe(0);
        expect(result.stdout).toContain(`Usage: wokey-node ${usage}`);
        expect(calls(box)).toBe('');
      });
    }
  }

  it('prints usage for `help <command>` without running it', () => {
    const box = sandbox();
    const result = runShellWrapper(wrapperPath, box, ['help', 'uninstall-service']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Usage: wokey-node uninstall-service');
    expect(calls(box)).toBe('');
  });

  it('treats --help after other options as a help request', () => {
    const box = sandbox();
    const result = runShellWrapper(wrapperPath, box, ['uninstall', '--purge', '--help']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Usage: wokey-node uninstall [--purge]');
    expect(calls(box)).toBe('');
  });

  it('rejects unexpected arguments instead of running the command', () => {
    for (const args of [
      ['uninstall-service', 'now'],
      ['update', 'latest'],
      ['stop', 'all'],
      ['uninstall', '--purge', 'extra'],
      ['uninstall', 'everything'],
    ]) {
      const box = sandbox();
      const result = runShellWrapper(wrapperPath, box, args);
      expect(result.status, args.join(' ')).toBe(64);
      expect(result.stderr).toContain('Usage: wokey-node');
      expect(calls(box)).toBe('');
    }
  });
});

describe('macOS wrapper help is side-effect free', () => {
  const wrapperPath = new URL('../packaging/macos/provider-node', import.meta.url).pathname;
  const commands: Array<[string, string]> = [
    ['serve', 'serve'],
    ['open', 'open'],
    ['start', 'restart'],
    ['restart', 'restart'],
    ['update', 'update'],
    ['uninstall', 'uninstall [--purge]'],
    ['status', 'status'],
    ['logs', 'logs'],
    ['version', 'version'],
    ['doctor', 'doctor'],
  ];

  for (const [command, usage] of commands) {
    for (const flag of helpFlags) {
      it(`prints usage for \`${command} ${flag}\` without running it`, () => {
        const box = sandbox();
        const result = runShellWrapper(wrapperPath, box, [command, flag]);
        expect(result.status).toBe(0);
        expect(result.stdout).toContain(`Usage: wokey-node ${usage}`);
        expect(calls(box)).toBe('');
      });
    }
  }

  it('treats --help after other options as a help request', () => {
    for (const args of [
      ['update', '--automatic', '--help'],
      ['uninstall', '--purge', '-h'],
    ]) {
      const box = sandbox();
      const result = runShellWrapper(wrapperPath, box, args);
      expect(result.status, args.join(' ')).toBe(0);
      expect(calls(box)).toBe('');
    }
  });

  it('rejects unexpected arguments instead of running the command', () => {
    for (const args of [
      ['restart', 'now'],
      ['update', '--automatic', 'extra'],
      ['uninstall', '--purge', 'extra'],
    ]) {
      const box = sandbox();
      const result = runShellWrapper(wrapperPath, box, args);
      expect(result.status, args.join(' ')).toBe(64);
      expect(result.stderr).toContain('Usage: wokey-node');
      expect(calls(box)).toBe('');
    }
  });
});

const pwsh = ['pwsh', 'powershell'].find(
  (candidate) => spawnSync(candidate, ['-NoProfile', '-Command', 'exit 0']).status === 0,
);

describe.skipIf(!pwsh)('Windows wrapper help is side-effect free', () => {
  const wrapperPath = new URL('../packaging/windows/wokey-node.ps1', import.meta.url).pathname;

  // On a non-Windows host the scheduled-task cmdlets do not exist, so a command
  // that actually ran would fail instead of exiting 0 with its usage.
  function runPowerShellWrapper(args: string[]) {
    const dir = mkdtempSync(join(tmpdir(), 'wokey-windows-wrapper-'));
    directories.push(dir);
    return spawnSync(pwsh as string, ['-NoProfile', '-File', wrapperPath, ...args], {
      encoding: 'utf8',
      env: { ...process.env, LOCALAPPDATA: join(dir, 'local'), APPDATA: join(dir, 'roaming') },
    });
  }

  const commands: Array<[string, string]> = [
    ['uninstall-service', 'uninstall-service'],
    ['install-service', 'install-service'],
    ['uninstall', 'uninstall [--purge]'],
    ['update', 'update'],
    ['stop', 'stop'],
    ['restart', 'restart'],
    ['start', 'restart'],
    ['start-daemon', 'start-daemon'],
    ['serve', 'serve'],
  ];

  for (const [command, usage] of commands) {
    for (const flag of helpFlags) {
      it(`prints usage for \`${command} ${flag}\` without running it`, () => {
        const result = runPowerShellWrapper([command, flag]);
        expect(result.status).toBe(0);
        expect(result.stdout).toContain(`Usage: wokey-node ${usage}`);
      });
    }
  }

  it('prints usage for `help <command>` and for --help after other options', () => {
    const helpFirst = runPowerShellWrapper(['help', 'uninstall-service']);
    expect(helpFirst.status).toBe(0);
    expect(helpFirst.stdout).toContain('Usage: wokey-node uninstall-service');

    const helpLast = runPowerShellWrapper(['uninstall', '--purge', '--help']);
    expect(helpLast.status).toBe(0);
    expect(helpLast.stdout).toContain('Usage: wokey-node uninstall [--purge]');
  });

  it('rejects unexpected arguments instead of running the command', () => {
    const result = runPowerShellWrapper(['uninstall-service', 'now']);
    expect(result.status).toBe(64);
    expect(result.stderr).toContain('unexpected argument: now');
  });
});
