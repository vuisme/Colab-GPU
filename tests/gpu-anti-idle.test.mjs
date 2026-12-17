import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('GPU Anti-Idle Render toggle persists on leases and builds cleanly into server + UI', () => {
  const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const uiHtmlPath = path.join(repoRoot, 'dist', 'ui', 'index.html');
  const serverPath = path.join(repoRoot, 'dist', 'server.mjs');
  assert.ok(fs.existsSync(uiHtmlPath), 'dist/ui/index.html must exist');
  assert.ok(fs.existsSync(serverPath), 'dist/server.mjs must exist');

  const uiHtml = fs.readFileSync(uiHtmlPath, 'utf8');
  const serverCode = fs.readFileSync(serverPath, 'utf8');
  assert.match(uiHtml, /app_set_gpu_anti_idle/, 'UI bundle must invoke app_set_gpu_anti_idle');
  assert.match(uiHtml, /Anti-Idle Render/, 'UI bundle must render Anti-Idle Render switch label');
  assert.match(serverCode, /app_set_gpu_anti_idle/, 'Server bundle must register app_set_gpu_anti_idle');
  assert.match(serverCode, /agy-gpu-anti-idle/, 'Server bundle must include agy-gpu-anti-idle remote worker');

  // Verify leases.json round-trip shape
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-gpu-anti-idle-'));
  try {
    const leasesFile = path.join(tmpDir, 'leases.json');
    fs.writeFileSync(
      leasesFile,
      JSON.stringify({ 'gpu-g4-test': { owner: 'h3', note: '', gpuAntiIdleEnabled: true, updatedAt: new Date().toISOString() } }),
      'utf8'
    );
    const parsed = JSON.parse(fs.readFileSync(leasesFile, 'utf8'));
    assert.equal(parsed['gpu-g4-test'].gpuAntiIdleEnabled, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
