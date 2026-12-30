import assert from 'node:assert/strict'
import { linkSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readRegularFile } from '../../scripts/security/read-regular-file.mjs'
import { readCutoverCandidateFile } from '../../scripts/security/verify-platform-activity-cutover.mjs'
import { packageFrontendBuild } from '../../scripts/security/frontend-release-attestation.mjs'

function temporaryRoot(t) {
  const root = mkdtempSync(join(tmpdir(), 'lester-file-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

test('release reads preserve exact file bytes and enforce limits before allocation', t => {
  const root = temporaryRoot(t)
  const path = join(root, 'file')
  const bytes = Buffer.from([0, 1, 255])
  writeFileSync(path, bytes)
  assert.deepEqual(readRegularFile(path, 'Fixture', 3), bytes)
  assert.throws(() => readRegularFile(path, 'Fixture', 2), /byte limit/)
  assert.equal(readRegularFile(path, 'Fixture', 2, { skipOversized: true }), null)
  writeFileSync(path, '')
  assert.equal(readRegularFile(path, 'Fixture', 0).length, 0)
  assert.throws(() => readRegularFile(path, 'Fixture', 3, { minimumBytes: 1 }), /empty/)
  assert.throws(() => readRegularFile(root, 'Fixture', 10), /regular non-symlink file/)
})

test('release readers reject symlinks and multiply linked inputs before parsing or packaging', t => {
  const root = temporaryRoot(t)
  const file = join(root, 'candidate.json')
  const alias = join(root, 'alias.json')
  writeFileSync(file, '{}')
  symlinkSync(file, alias)
  assert.throws(() => readCutoverCandidateFile(alias), /non-symlink/)
  rmSync(alias)
  linkSync(file, alias)
  assert.throws(() => readCutoverCandidateFile(file), /one link/)
  assert.throws(() => packageFrontendBuild(root, join(root, 'output')), /one link/)
})
