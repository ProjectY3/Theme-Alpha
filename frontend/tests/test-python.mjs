import { execFileSync } from 'node:child_process';

// Test-only interpreter discovery. Explicit overrides are executable paths, not shell commands.
export function resolveTestPython({ env = process.env, platform = process.platform, execute = execFileSync } = {}) {
  const explicit = env.BYOD_TEST_PYTHON !== undefined;
  if (explicit && !env.BYOD_TEST_PYTHON.trim()) {
    throw new Error('BYOD_TEST_PYTHON must name a usable Python 3 executable');
  }
  const candidates = explicit
    ? [{ file: env.BYOD_TEST_PYTHON, args: [] }]
    : [{ file: 'python3', args: [] }, { file: 'python', args: [] },
      ...(platform === 'win32' ? [{ file: 'py', args: ['-3'] }] : [])];
  for (const candidate of candidates) {
    try {
      const major = execute(candidate.file, [...candidate.args, '-B', '-c', 'import sys; print(sys.version_info.major)'], {
        encoding: 'utf8', timeout: 5000, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      });
      if (String(major).trim() === '3') return candidate;
    } catch {
      // Probe failures do not leak process output or create a fallback for explicit overrides.
    }
  }
  throw new Error(explicit
    ? 'BYOD_TEST_PYTHON must name a usable Python 3 executable; no fallback attempted'
    : 'No usable Python 3 found; set BYOD_TEST_PYTHON to an executable path');
}

export function runTestPython(args, options, config = {}) {
  const python = resolveTestPython(config);
  return (config.execute ?? execFileSync)(python.file, [...python.args, ...args], {
    ...options, shell: false, windowsHide: true,
  });
}
