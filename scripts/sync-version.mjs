#!/usr/bin/env node
/**
 * 同步多端版本号：
 *   node scripts/sync-version.mjs            # 以 package.json 为准同步其它文件
 *   node scripts/sync-version.mjs 2.0.6      # 先改 package.json 再同步
 * 同步目标：package.json / package-lock.json / src-tauri/tauri.conf.json / android/app/build.gradle
 */
import fs from 'node:fs'

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/
const files = {
  pkg: 'package.json',
  lock: 'package-lock.json',
  tauri: 'src-tauri/tauri.conf.json',
  android: 'android/app/build.gradle',
}

const pkgRaw = fs.readFileSync(files.pkg, 'utf8')
const current = JSON.parse(pkgRaw).version
const target = process.argv[2] || current
if (!SEMVER.test(target)) {
  console.error(`[sync-version] invalid version: ${target}`)
  process.exit(1)
}

// package.json
if (target !== current) {
  const next = pkgRaw.replace(/("version":\s*")[^"]+(")/, `$1${target}$2`)
  fs.writeFileSync(files.pkg, next)
  console.log(`[sync-version] package.json -> ${target}`)
}

// package-lock.json（顶层 version 与 packages[""].version）
const lockRaw = fs.readFileSync(files.lock, 'utf8')
const lockNext = lockRaw
  .replace(/("version":\s*")[^"]+(")/, `$1${target}$2`)
  .replace(/("packages":\s*\{\s*"":\s*\{\s*"name":\s*"[^"]+",\s*"version":\s*")[^"]+(")/, `$1${target}$2`)
if (lockNext !== lockRaw) {
  fs.writeFileSync(files.lock, lockNext)
  console.log(`[sync-version] package-lock.json -> ${target}`)
}

// src-tauri/tauri.conf.json（保留原文件换行符与缩进）
const tauriRaw = fs.readFileSync(files.tauri, 'utf8')
const tauriNext = tauriRaw.replace(/("version"\s*:\s*")[^"]+(")/, `$1${target}$2`)
if (tauriNext !== tauriRaw) {
  fs.writeFileSync(files.tauri, tauriNext)
  console.log(`[sync-version] src-tauri/tauri.conf.json -> ${target}`)
}

// android/app/build.gradle（versionName + versionCode：major*100 + minor*10 + patch）
const [maj, min, pat] = target.split(/[.-]/).slice(0, 3).map((n) => parseInt(n, 10) || 0)
const versionCode = maj * 100 + min * 10 + pat
const androidRaw = fs.readFileSync(files.android, 'utf8')
const androidNext = androidRaw
  .replace(/(versionCode\s+)\d+/, `$1${versionCode}`)
  .replace(/(versionName\s+")[^"]+(")/, `$1${target}$2`)
if (androidNext !== androidRaw) {
  fs.writeFileSync(files.android, androidNext)
  console.log(`[sync-version] android/app/build.gradle -> ${target} (versionCode ${versionCode})`)
}

console.log(`[sync-version] OK: ${target}`)
