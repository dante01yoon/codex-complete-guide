import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const disableIntegrations = ['--disable', 'apps', '--disable', 'plugins'];
const servers = JSON.parse(execFileSync('codex', ['mcp', 'list', '--json', ...disableIntegrations], {
  cwd,
  encoding: 'utf8',
}));
const disableServers = servers.flatMap(({ name, enabled }) =>
  enabled ? ['-c', `mcp_servers.${name}.enabled=false`] : [],
);

const result = spawnSync('codex', [
  'exec', '-s', 'read-only', '-c', 'approval_policy="never"',
  ...disableIntegrations, ...disableServers,
  '이 세션은 읽기 전용이다. 아래 인계 내용과 부모의 읽기 전용 설정을 ev_reviewer에게 전달하고 해당 역할만 호출해 ' +
    '실제 응답을 반환해라. 파일과 외부 시스템은 읽기만 해라.',
], { cwd, stdio: 'inherit' });

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
