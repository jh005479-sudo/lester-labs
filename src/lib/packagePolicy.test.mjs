import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

test('major-specific overrides require a matching lock entry and check nested copies', () => {
  const root = mkdtempSync(join(tmpdir(), 'lester-policy-'))
  try {
    const verifier = 'scripts/security/verify-package-policy.mjs'
    for (const dir of ['scripts/security', 'contracts', '.github/workflows']) {
      mkdirSync(join(root, dir), { recursive: true })
    }
    copyFileSync(new URL('../../' + verifier, import.meta.url), join(root, verifier))
    for (const dir of ['', 'contracts/']) {
      for (const file of ['package.json', 'package-lock.json', '.npmrc']) {
        const source = new URL('../../' + dir + file, import.meta.url)
        copyFileSync(source, join(root, dir, file))
      }
    }
    const check = () => spawnSync(process.execPath, [verifier], { cwd: root, encoding: 'utf8' })
    const initial = check()
    assert.equal(initial.status, 0, initial.stderr)

    const manifestPath = join(root, 'package.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    manifest.overrides['semver@99'] = '99.0.0'
    writeFileSync(manifestPath, JSON.stringify(manifest))
    assert.match(check().stderr, /override semver@99 must match/)
    delete manifest.overrides['semver@99']
    writeFileSync(manifestPath, JSON.stringify(manifest))

    const lockPath = join(root, 'package-lock.json')
    const lock = JSON.parse(readFileSync(lockPath, 'utf8'))
    lock.packages['node_modules/example/node_modules/semver'] = { version: '6.3.1' }
    writeFileSync(lockPath, JSON.stringify(lock))
    const drifted = check()
    assert.equal(drifted.status, 1)
    assert.match(drifted.stderr, /override semver@6 must match/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
