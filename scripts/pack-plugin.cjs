const { createHash } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { packageFileName } = require('./package-name.cjs')

const { existsSync } = require('node:fs')
const { pathToFileURL } = require('node:url')
const DEFAULT_TWILIGHT_ROOT = ['Twilight_Echo', 'Twilight_Echo-main']
  .map(name => path.resolve(__dirname, '..', '..', name))
  .find(root => existsSync(path.join(root, 'packages/create-twilight-plugin/lib/zip.cjs')))

function readArg(name) {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, 'utf-8'))
}

async function main() {
  const pluginName = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : null
  if (!pluginName) throw new Error('Usage: node scripts/pack-plugin.cjs <plugin-directory-name>')

  const repoRoot = path.resolve(__dirname, '..')
  const pluginRoot = path.join(repoRoot, 'plugins', pluginName)
  const twilightRoot = path.resolve(
    process.env.TWILIGHT_ECHO_ROOT || readArg('--twilight-root') || DEFAULT_TWILIGHT_ROOT
  )
  const { createZip } = require(
    path.join(twilightRoot, 'packages', 'create-twilight-plugin', 'lib', 'zip.cjs')
  )
  const { validatePluginManifest } = require(
    path.join(twilightRoot, 'packages', 'create-twilight-plugin', 'lib', 'manifest.cjs')
  )

  const manifestPath = path.join(pluginRoot, 'plugin.json')
  const rawManifest = await readJson(manifestPath)
  const manifest = validatePluginManifest(rawManifest)
  const packageName = packageFileName(manifest)
  const configPath = path.join(repoRoot, 'r2.json')
  const preview = existsSync(configPath) && (await readJson(configPath)).excludedPlugins?.[manifest.id]
  const packagesDir = path.join(repoRoot, 'packages', preview ? 'local-preview' : '')
  const stagingDir = path.join(repoRoot, '.cache', `${manifest.id}-${manifest.version}`)
  const packagePath = path.join(packagesDir, packageName)
  await fs.mkdir(packagesDir, { recursive: true })
  const existing = (await fs.readdir(packagesDir)).find(name => name.toLowerCase() === packageName.toLowerCase())
  if (existing) {
    const { readPackageManifest } = await import('./generate-index.mjs')
    const owner = await readPackageManifest(path.join(packagesDir, existing))
    if (existing !== packageName || owner.id !== manifest.id || owner.version !== manifest.version) {
      throw new Error(`${packageName} conflicts with ${owner.id} ${owner.version}`)
    }
  }

  const stagingRelative = path.relative(path.join(repoRoot, '.cache'), stagingDir)
  if (!stagingRelative || stagingRelative.startsWith('..') || path.isAbsolute(stagingRelative))
    throw new Error('Invalid package staging directory')
  await fs.rm(stagingDir, { recursive: true, force: true })
  await fs.mkdir(stagingDir, { recursive: true })
  await fs.copyFile(manifestPath, path.join(stagingDir, 'plugin.json'))
  if (manifest.main) {
    await fs.copyFile(path.join(pluginRoot, manifest.main), path.join(stagingDir, manifest.main))
  }
  if (manifest.binary) {
    for (const binaryPath of Object.values(manifest.binary)) {
      await fs.mkdir(path.dirname(path.join(stagingDir, binaryPath)), {
        recursive: true
      })
      await fs.copyFile(path.join(pluginRoot, binaryPath), path.join(stagingDir, binaryPath))
    }
  }
  // Some providers ship a host-side runtime helper that is intentionally not
  // imported by the utility-process entry. Keep those files in the package
  // without including tests or development-only files.
  const runtimeFiles = rawManifest.runtimeFiles ?? []
  if (!Array.isArray(runtimeFiles)) {
    throw new Error('plugin.json runtimeFiles must be an array')
  }
  const themeFiles = (rawManifest.contributes?.themes ?? [])
    .map((theme) => theme.stylesheet)
    .filter(Boolean)
  const packageFiles = new Set([
    ...runtimeFiles,
    ...themeFiles,
    ...(rawManifest.icon ? [rawManifest.icon] : [])
  ])
  for (const runtimePath of packageFiles) {
    if (typeof runtimePath !== 'string' || !runtimePath.trim()) {
      throw new Error('plugin.json runtimeFiles must contain non-empty relative paths')
    }
    const normalized = runtimePath.trim().replace(/\\/g, '/')
    const relative = path.posix.normalize(normalized)
    if (
      relative === '.' ||
      relative === '..' ||
      relative.startsWith('../') ||
      path.posix.isAbsolute(relative) ||
      path.win32.isAbsolute(normalized)
    ) {
      throw new Error(`plugin.json runtimeFiles path escapes the plugin root: ${runtimePath}`)
    }
    const sourcePath = path.join(pluginRoot, ...relative.split('/'))
    const targetPath = path.join(stagingDir, ...relative.split('/'))
    const sourceStats = await fs.stat(sourcePath)
    if (sourceStats.isDirectory()) await fs.cp(sourcePath, targetPath, { recursive: true })
    else {
      await fs.mkdir(path.dirname(targetPath), { recursive: true })
      await fs.copyFile(sourcePath, targetPath)
    }
  }
  for (const supplementalFile of ['THIRD_PARTY_NOTICES.md']) {
    try {
      await fs.copyFile(
        path.join(pluginRoot, supplementalFile),
        path.join(stagingDir, supplementalFile)
      )
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
  }
  // vendor/ 目录（如内嵌的上游 bundle）随包分发
  const vendorDir = path.join(pluginRoot, 'vendor')
  try {
    const vendorStat = await fs.stat(vendorDir)
    if (vendorStat.isDirectory()) {
      await fs.cp(vendorDir, path.join(stagingDir, 'vendor'), {
        recursive: true
      })
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }

  // Providers with an Android runtime ship the QuickJS script that
  // sdk/android/build.mjs bundles from android.mjs (the source stays out).
  if (rawManifest.androidRuntime) {
    const { buildAndroidPlugin } = await import(
      pathToFileURL(path.join(repoRoot, 'sdk', 'android', 'build.mjs')).href
    )
    const { code } = await buildAndroidPlugin(pluginRoot, {
      outfile: path.join(stagingDir, ...rawManifest.androidRuntime.entry.split('/'))
    })
    console.log(`Built ${rawManifest.androidRuntime.entry} (${code.length} chars)`)
  }

  for (const experience of rawManifest.contributes?.experiences ?? []) {
    await fs.access(path.join(stagingDir, experience.entry))
  }
  await createZip(stagingDir, packagePath, {
    includeDist: (rawManifest.contributes?.experiences ?? []).some(experience => experience.entry.startsWith('dist/'))
  })
  await fs.rm(stagingDir, { recursive: true, force: true })

  const buffer = await fs.readFile(packagePath)
  const checksumSha256 = createHash('sha256').update(buffer).digest('hex')

  console.log(`Packed ${packagePath}`)
  console.log(`sha256 ${checksumSha256}`)
  console.log('Run node scripts/generate-index.mjs to refresh plugins.json')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
