#!/usr/bin/env node
/**
 * 同步/校验多端版本号：
 *   node scripts/sync-version.mjs            # 以 package.json 为准同步其它文件
 *   node scripts/sync-version.mjs 3.0.1      # 先改 package.json 再同步
 *   node scripts/sync-version.mjs --check    # 只校验一致性，不写文件（CI/发版门禁）
 * 同步目标：package.json / package-lock.json / android/app/build.gradle
 */
import fs from 'node:fs'

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/
const files = {
  pkg: 'package.json',
  lock: 'package-lock.json',
  android: 'android/app/build.gradle',
}

function versionCodeOf(version) {
  const [maj, min, pat] = version.split(/[.-]/).slice(0, 3).map((n) => parseInt(n, 10) || 0)
  // major*10000 + minor*100 + patch：minor/patch 各留 2 位，避免 3.0.10 与 3.1.0 碰撞
  return maj * 10000 + min * 100 + pat
}

const pkgRaw = fs.readFileSync(files.pkg, 'utf8')
const current = JSON.parse(pkgRaw).version
const args = process.argv.slice(2)
const checkOnly = args.includes('--check')
const versionArg = args.find((a) => !a.startsWith('--'))
if (checkOnly && versionArg) {
  console.error('[sync-version] --check does not accept a target version')
  process.exit(1)
}

const target = versionArg || current
if (!SEMVER.test(target)) {
  console.error(`[sync-version] invalid version: ${target}` )
  process.exit(1)
}

const versionCode = versionCodeOf(target)

if (checkOnly) {
  const problems = []

  const lockRaw = fs.readFileSync(files.lock, 'utf8')
  let lock = null
  try {
    lock = JSON.parse(lockRaw)
  } catch {
    problems.push('package-lock.json is not valid JSON')
  }
  if (lock) {
    if (lock.version !== target) {
      problems.push(`package-lock.json version is ${lock.version}, expected ${target}` )
    }
    const rootPkg = lock.packages && lock.packages['']
    if (!rootPkg || rootPkg.version !== target) {
      problems.push(`package-lock.json packages[""].version is ${rootPkg && rootPkg.version}, expected ${target}` )
    }
  }

  const androidRaw = fs.readFileSync(files.android, 'utf8')
  const codeMatch = androidRaw.match(/versionCode\s+(\d+)/)
  const nameMatch = androidRaw.match(/versionName\s+"([^"]+)"/)
  if (!codeMatch || Number(codeMatch[1]) !== versionCode) {
    problems.push(`android/app/build.gradle versionCode is ${codeMatch ? codeMatch[1] : 'missing'}, expected ${versionCode}` )
  }
  if (!nameMatch || nameMatch[1] !== target) {
    problems.push(`android/app/build.gradle versionName is ${nameMatch ? nameMatch[1] : 'missing'}, expected ${target}` )
  }

  if (problems.length > 0) {
    for (const problem of problems) {
      console.error(`[sync-version] DRIFT: ${problem}` )
    }
    console.error('[sync-version] FAILED: run "npm run sync-version" before releasing')
    process.exit(1)
  }
  console.log(`[sync-version] OK: all targets in sync (version ${target}, versionCode ${versionCode})` )
  process.exit(0)
}

// package.json
if (target !== current) {
  const next = pkgRaw.replace(/("version":\s*")[^"]+(")/, `$1${target}$2` )
  fs.writeFileSync(files.pkg, next)
  console.log(`[sync-version] package.json -> ${target}` )
}

// package-lock.json（顶层 version 与 packages[""].version）
const lockRaw = fs.readFileSync(files.lock, 'utf8')
const lockNext = lockRaw
  .replace(/("version":\s*")[^"]+(")/, `$1${target}$2` )
  .replace(/("packages":\s*\{\s*"":\s*\{\s*"name":\s*"[^"]+",\s*"version":\s*")[^"]+(")/, `$1${target}$2` )
if (lockNext !== lockRaw) {
  fs.writeFileSync(files.lock, lockNext)
  console.log(`[sync-version] package-lock.json -> ${target}` )
}

// android/app/build.gradle（versionName + versionCode：major*10000 + minor*100 + patch）
const androidRaw = fs.readFileSync(files.android, 'utf8')
const androidNext = androidRaw
  .replace(/(versionCode\s+)\d+/, `$1${versionCode}` )
  .replace(/(versionName\s+")[^"]+(")/, `$1${target}$2` )
if (androidNext !== androidRaw) {
  fs.writeFileSync(files.android, androidNext)
  console.log(`[sync-version] android/app/build.gradle -> ${target} (versionCode ${versionCode})` )
}

console.log(`[sync-version] OK: ${target}` )
