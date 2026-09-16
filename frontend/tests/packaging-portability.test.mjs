import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const resolverURL = new URL('./test-python.mjs', import.meta.url);
async function resolver() {
  assert.ok(existsSync(resolverURL), 'expected shared portable test-only Python resolver');
  return import(resolverURL.href);
}

test('explicit Python executable preserves spaces, is probed without shell, and is preferred', async () => {
  const { resolveTestPython } = await resolver();
  const calls = [];
  const result = resolveTestPython({ env: { BYOD_TEST_PYTHON: '/some path/python3' }, platform: 'linux',
    execute: (file, args, options) => { calls.push({ file, args, options }); return '3\n'; } });
  assert.deepEqual(result, { file: '/some path/python3', args: [] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.shell, false);
  assert.deepEqual(calls[0].args.slice(0, 2), ['-B', '-c']);
});

test('invalid or blank explicit override fails clearly without silent fallback', async () => {
  const { resolveTestPython } = await resolver();
  let calls = 0;
  assert.throws(() => resolveTestPython({ env: { BYOD_TEST_PYTHON: 'missing' },
    execute: () => { calls++; throw new Error('ENOENT'); } }), /BYOD_TEST_PYTHON.*Python 3/);
  assert.equal(calls, 1);
  assert.throws(() => resolveTestPython({ env: { BYOD_TEST_PYTHON: '  ' } }), /BYOD_TEST_PYTHON/);
});

test('POSIX resolver rejects Python 2 and searches python3 then python', async () => {
  const { resolveTestPython } = await resolver();
  const calls = [];
  const result = resolveTestPython({ env: {}, platform: 'linux', execute: (file) => {
    calls.push(file); return file === 'python3' ? '2\n' : '3\n';
  } });
  assert.deepEqual(calls, ['python3', 'python']);
  assert.deepEqual(result, { file: 'python', args: [] });
});

test('Windows py launcher prefix is retained for probe and actual execution', async () => {
  const { resolveTestPython, runTestPython } = await resolver();
  const calls = [];
  const execute = (file, args) => {
    calls.push({ file, args });
    if (file !== 'py') throw new Error('not found');
    return args.at(-1) === 'print(42)' ? '42\n' : '3\n';
  };
  const config = { env: {}, platform: 'win32', execute };
  assert.deepEqual(resolveTestPython(config), { file: 'py', args: ['-3'] });
  assert.equal(runTestPython(['-B', '-c', 'print(42)'], {}, config), '42\n');
  assert.deepEqual(calls.at(-1), { file: 'py', args: ['-3', '-B', '-c', 'print(42)'] });
});

test('no usable Python 3 gives a bounded actionable error', async () => {
  const { resolveTestPython } = await resolver();
  assert.throws(() => resolveTestPython({ env: {}, platform: 'linux', execute: () => 'not Python' }),
    /Python 3.*BYOD_TEST_PYTHON/);
});

test('real non-Python executable cannot satisfy explicit override', async () => {
  const { resolveTestPython } = await resolver();
  assert.throws(() => resolveTestPython({ env: { BYOD_TEST_PYTHON: process.execPath }, execute: execFileSync }),
    /BYOD_TEST_PYTHON.*Python 3/);
});
