// Checks the production build in dist/ (ADR 0009). Run it after "npm run build".
// 1. The initial JS (the scripts that index.html loads) is 200 KB gzip or less.
// 2. The PWA can be installed: the manifest has the required fields, and the service worker exists.
// 3. The icons are PNG files of the declared size. Firefox on Android shows an empty circle when
//    the manifest has no PNG icon (an SVG icon is not enough). The maskable icon and the Apple
//    touch icon have no transparent pixels: the system cuts their corners itself.
// 4. The manifest link sends the credentials, so the manifest also loads behind basic auth (staging).
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const PNG_SIGNATURE = '89504e470d0a1a0a'

// Reads the size and the colour type from the first bytes of a PNG file.
function pngInfo(file) {
  if (!existsSync(file)) return undefined
  const bytes = readFileSync(file)
  if (bytes.subarray(0, 8).toString('hex') !== PNG_SIGNATURE) return undefined
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    // 4 = grey with alpha, 6 = colour with alpha.
    hasAlpha: [4, 6].includes(bytes[25]),
  }
}

const dist = new URL('../dist/', import.meta.url).pathname
const budgetKb = 200
const errors = []

const html = readFileSync(join(dist, 'index.html'), 'utf8')
const scripts = [...html.matchAll(/<script[^>]+src="\/([^"]+\.js)"/g)].map(
  (m) => m[1],
)
const preloads = [
  ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="\/([^"]+\.js)"/g),
].map((m) => m[1])
const initial = [...new Set([...scripts, ...preloads])]
if (initial.length === 0) errors.push('index.html loads no script.')

let totalBytes = 0
for (const file of initial) {
  const size = gzipSync(readFileSync(join(dist, file))).length
  totalBytes += size
  console.log(`  ${file}: ${(size / 1024).toFixed(1)} KB gzip`)
}
const totalKb = totalBytes / 1024
console.log(`Initial JS: ${totalKb.toFixed(1)} KB gzip (budget ${budgetKb} KB)`)
if (totalKb > budgetKb)
  errors.push(
    `Initial JS is ${totalKb.toFixed(1)} KB gzip. The budget is ${budgetKb} KB.`,
  )

const manifestPath = join(dist, 'manifest.webmanifest')
if (!existsSync(manifestPath)) {
  errors.push('dist/manifest.webmanifest is missing.')
} else {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  for (const field of ['name', 'short_name', 'start_url', 'display', 'icons']) {
    if (
      !manifest[field] ||
      (Array.isArray(manifest[field]) && manifest[field].length === 0)
    ) {
      errors.push(`The manifest has no "${field}".`)
    }
  }
  if (!['standalone', 'fullscreen', 'minimal-ui'].includes(manifest.display)) {
    errors.push(
      `The manifest "display" is "${manifest.display}". The app cannot be installed with it.`,
    )
  }

  const icons = Array.isArray(manifest.icons) ? manifest.icons : []
  const wanted = [
    { size: 192, purpose: 'any' },
    { size: 512, purpose: 'any' },
    { size: 512, purpose: 'maskable' },
  ]
  for (const { size, purpose } of wanted) {
    const icon = icons.find(
      (i) =>
        i.type === 'image/png' &&
        i.sizes === `${size}x${size}` &&
        (i.purpose ?? 'any') === purpose,
    )
    if (!icon) {
      errors.push(`The manifest has no PNG icon ${size}x${size} (${purpose}).`)
      continue
    }
    const info = pngInfo(join(dist, icon.src.replace(/^\//, '')))
    if (!info) {
      errors.push(`The icon ${icon.src} is missing or is not a PNG file.`)
    } else if (info.width !== size || info.height !== size) {
      errors.push(
        `The icon ${icon.src} is ${info.width}x${info.height}. The manifest says ${size}x${size}.`,
      )
    } else if (purpose === 'maskable' && info.hasAlpha) {
      errors.push(`The maskable icon ${icon.src} has transparent pixels.`)
    }
  }
}

const apple = pngInfo(join(dist, 'apple-touch-icon.png'))
if (!html.includes('rel="apple-touch-icon"'))
  errors.push('index.html has no apple-touch-icon link.')
if (!apple) {
  errors.push('dist/apple-touch-icon.png is missing or is not a PNG file.')
} else if (apple.width !== 180 || apple.height !== 180 || apple.hasAlpha) {
  errors.push(
    `dist/apple-touch-icon.png must be 180x180 with no transparent pixels (it is ${apple.width}x${apple.height}).`,
  )
}
if (!html.includes('manifest.webmanifest'))
  errors.push('index.html has no link to the manifest.')
// Staging is behind basic auth. A browser fetches the manifest without the password, unless the
// link has crossorigin="use-credentials". Without the manifest, Firefox on Android installs a
// plain shortcut: a letter icon and the current page as the start page.
const manifestLink = html.match(/<link[^>]*rel="manifest"[^>]*>/)?.[0] ?? ''
if (!manifestLink.includes('crossorigin="use-credentials"'))
  errors.push('The manifest link has no crossorigin="use-credentials".')
if (!existsSync(join(dist, 'sw.js')))
  errors.push('dist/sw.js (the service worker) is missing.')

if (errors.length > 0) {
  for (const e of errors) console.error(`ERROR: ${e}`)
  process.exit(1)
}
console.log('Build check: OK')
