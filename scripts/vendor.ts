// Vendors the format library at one commit into vendor/open-football-almanac, and checks the copy against VENDOR.json
// and, when given the library folder, against that commit.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPOSITORY = 'https://github.com/football-reborn/open-football-almanac'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TARGET = path.join(ROOT, 'vendor', 'open-football-almanac')
const VENDOR_FILE = 'VENDOR.json'
const RELATIVE_IMPORT = /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g

interface Vendor {
  repository: string
  commit: string
  files: Record<string, string>
}

function git(folder: string, args: string[]): Buffer {
  return execFileSync('git', ['-C', folder, ...args], { maxBuffer: 256 * 1024 * 1024 })
}

function gitText(folder: string, args: string[]): string {
  return git(folder, args).toString('utf8')
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function resolveCommit(folder: string, commit: string): string {
  const resolved = gitText(folder, ['rev-parse', '--verify', `${commit}^{commit}`]).trim()
  if (!/^[0-9a-f]{40}$/.test(resolved)) throw new Error(`not a commit: ${commit}`)
  return resolved
}

function treeOf(folder: string, commit: string): string[] {
  return gitText(folder, ['ls-tree', '-r', '-z', '--name-only', commit]).split('\0').filter((name) => name !== '')
}

function reachableSource(folder: string, commit: string, tree: string[]): string[] {
  const sources = new Set(tree.filter((name) => name.startsWith('src/')))
  if (!sources.has('src/browser.ts')) throw new Error(`src/browser.ts is absent at ${commit}`)
  const seen = new Set<string>()
  const queue = ['src/browser.ts']
  while (queue.length > 0) {
    const file = queue.shift()!
    if (seen.has(file) || !sources.has(file)) continue
    seen.add(file)
    const text = gitText(folder, ['show', `${commit}:${file}`])
    for (const match of text.matchAll(RELATIVE_IMPORT)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), match[1]!))
      if (sources.has(target) && !seen.has(target)) queue.push(target)
    }
  }
  return [...seen].sort()
}

function expectedFiles(folder: string, commit: string): Map<string, Buffer> {
  const tree = treeOf(folder, commit)
  const selected = new Set<string>()
  for (const required of ['LICENSE', 'package.json']) {
    if (!tree.includes(required)) throw new Error(`${required} is absent at ${commit}`)
    selected.add(required)
  }
  for (const name of tree) if (name.startsWith('docs/') || name.startsWith('schemas/')) selected.add(name)
  for (const name of reachableSource(folder, commit, tree)) selected.add(name)
  const files = new Map<string, Buffer>()
  for (const name of [...selected].sort()) files.set(name, git(folder, ['show', `${commit}:${name}`]))
  return files
}

function vendorText(files: Map<string, Buffer>, commit: string): string {
  const hashes: Record<string, string> = {}
  for (const name of [...files.keys()].sort()) hashes[name] = sha256(files.get(name)!)
  const vendor: Vendor = { repository: REPOSITORY, commit, files: hashes }
  return `${JSON.stringify(vendor, null, 2)}\n`
}

function copy(folder: string, commitArg: string): void {
  const commit = resolveCommit(folder, commitArg)
  const files = expectedFiles(folder, commit)
  fs.rmSync(TARGET, { recursive: true, force: true })
  fs.mkdirSync(TARGET, { recursive: true })
  for (const [name, bytes] of files) {
    const destination = path.join(TARGET, ...name.split('/'))
    fs.mkdirSync(path.dirname(destination), { recursive: true })
    fs.writeFileSync(destination, bytes)
  }
  fs.writeFileSync(path.join(TARGET, VENDOR_FILE), vendorText(files, commit))
  console.log(`vendored ${files.size} files at ${commit}`)
}

function readVendor(): Vendor {
  const raw = JSON.parse(fs.readFileSync(path.join(TARGET, VENDOR_FILE), 'utf8')) as Partial<Vendor>
  if (typeof raw.repository !== 'string' || typeof raw.commit !== 'string' || !raw.files || typeof raw.files !== 'object') {
    throw new Error(`${VENDOR_FILE} is malformed`)
  }
  const files: Record<string, string> = {}
  for (const [name, hash] of Object.entries(raw.files)) {
    if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) throw new Error(`${VENDOR_FILE} has a bad hash for ${name}`)
    files[name] = hash
  }
  return { repository: raw.repository, commit: raw.commit, files }
}

function diskFiles(dir: string, prefix = ''): string[] {
  if (!fs.existsSync(dir)) return []
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) out.push(...diskFiles(path.join(dir, entry.name), rel))
    else if (rel !== VENDOR_FILE) out.push(rel)
  }
  return out
}

function check(folderArg?: string): void {
  const vendor = readVendor()
  const errors: string[] = []
  if (vendor.repository !== REPOSITORY) errors.push(`repository is ${vendor.repository}, expected ${REPOSITORY}`)
  const listed = Object.keys(vendor.files).sort()
  const present = diskFiles(TARGET).sort()
  const listedSet = new Set(listed)
  const presentSet = new Set(present)
  for (const name of listed) {
    if (!presentSet.has(name)) {
      errors.push(`missing: ${name}`)
      continue
    }
    const bytes = fs.readFileSync(path.join(TARGET, ...name.split('/')))
    if (sha256(bytes) !== vendor.files[name]) errors.push(`differs: ${name}`)
  }
  for (const name of present) if (!listedSet.has(name)) errors.push(`extra: ${name}`)

  if (folderArg !== undefined) {
    const commit = resolveCommit(folderArg, vendor.commit)
    if (commit !== vendor.commit) errors.push(`commit is ${vendor.commit}, expected ${commit}`)
    const expected = expectedFiles(folderArg, vendor.commit)
    for (const [name, bytes] of expected) {
      const hash = sha256(bytes)
      if (!listedSet.has(name)) errors.push(`missing from ${VENDOR_FILE}: ${name}`)
      else if (vendor.files[name] !== hash) errors.push(`differs from commit: ${name}`)
    }
    for (const name of listed) if (!expected.has(name)) errors.push(`extra in ${VENDOR_FILE}: ${name}`)
  }

  if (errors.length > 0) {
    for (const error of errors) console.error(error)
    process.exitCode = 1
    return
  }
  console.log(`vendor check ok: ${listed.length} files at ${vendor.commit}`)
}

function usage(): void {
  console.error('usage: node scripts/vendor.ts copy <library folder> <commit>')
  console.error('       node scripts/vendor.ts check [<library folder>]')
  process.exitCode = 2
}

const [command, ...args] = process.argv.slice(2)
try {
  if (command === 'copy') {
    if (args.length !== 2) usage()
    else copy(path.resolve(process.cwd(), args[0]!), args[1]!)
  } else if (command === 'check') {
    if (args.length > 1) usage()
    else check(args[0] === undefined ? undefined : path.resolve(process.cwd(), args[0]!))
  } else {
    usage()
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
