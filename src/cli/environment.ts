import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

/** The folders of Windows itself are in neither of its lists. */
const WINDOWS = `
$all = @{}
foreach ($from in 'Machine', 'User') { $list = [Environment]::GetEnvironmentVariables($from); foreach ($name in $list.Keys) { $all[$name] = $list[$name] } }
$all['ProgramFiles'] = [Environment]::GetFolderPath('ProgramFiles')
$all['ProgramFiles(x86)'] = [Environment]::GetFolderPath('ProgramFilesX86')
$all['ProgramW6432'] = $all['ProgramFiles']
$all['CommonProgramFiles'] = [Environment]::GetFolderPath('CommonProgramFiles')
$all['ALLUSERSPROFILE'] = [Environment]::GetFolderPath('CommonApplicationData')
$all['PUBLIC'] = Split-Path ([Environment]::GetFolderPath('CommonDocuments'))
$all['COMPUTERNAME'] = [Environment]::MachineName
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$all | ConvertTo-Json -Compress`;

const askWindows = async () => (await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS], { encoding: 'utf8', timeout: 20_000, windowsHide: true })).stdout;

/** Orca gives a plugin a few variables only. The checks of a project and the browser for pictures need what a terminal has. */
export async function fillEnvironment(env: NodeJS.ProcessEnv = process.env, ask = askWindows): Promise<void> {
  const known: Record<string, string | null> = JSON.parse(await ask());
  const has = new Set(Object.keys(env).map((name) => name.toUpperCase()));
  for (const [name, value] of Object.entries(known)) if (value && !has.has(name.toUpperCase())) env[name] = value;
}
