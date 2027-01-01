// Builds dist/SaTa Rush.app from the installed Electron runtime. Run on a Mac: npm ci, then npm run build:mac.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const stampVersion = require('./version.cjs')
if (process.platform !== 'darwin') throw Error('The Mac app can only be built on a Mac.')

const run = (command, ...args) => execFileSync(command, args, {stdio:['ignore','ignore','inherit']})
const runtime = path.resolve(path.dirname(require('electron')), '../..')
const app = path.join(__dirname, 'dist', 'SaTa Rush.app')
const contents = path.join(app, 'Contents')
const resources = path.join(contents, 'Resources')

// 1. Electron with the game inside. ditto keeps the links its frameworks need.
fs.rmSync(app, {recursive:true,force:true})
fs.mkdirSync(path.dirname(app), {recursive:true})
run('ditto', runtime, app)
fs.rmSync(path.join(resources, 'default_app.asar'), {force:true})
fs.cpSync(path.join(__dirname, 'resources/app'), path.join(resources, 'app'), {recursive:true})
const version = stampVersion(path.join(resources, 'app/package.json'), path.join(resources, 'app/game/index.html'))

// 2. Icon
const icons = fs.mkdtempSync(path.join(os.tmpdir(), 'sata-rush-')) + '/icon.iconset'
fs.mkdirSync(icons)
for (const size of [16, 32, 128, 256]) run('sips', '-z', size, size, path.join(__dirname, 'resources/app/icon.png'), '--out', `${icons}/icon_${size}x${size}.png`)
run('iconutil', '-c', 'icns', icons, '-o', path.join(resources, 'electron.icns'))
fs.rmSync(path.dirname(icons), {recursive:true})

// 3. Name, version and the questions macOS asks the player
for (const [key, value] of Object.entries({
  CFBundleName: 'SaTa Rush',
  CFBundleDisplayName: 'SaTa Rush',
  CFBundleIdentifier: 'com.satarush.desktop',
  CFBundleShortVersionString: version,
  CFBundleVersion: version,
  NSCameraUsageDescription: 'The camera sees your hand when you drive with it.',
  NSLocalNetworkUsageDescription: 'LAN races connect to other players on your network.'
})) run('plutil', '-replace', key, '-string', value, path.join(contents, 'Info.plist'))

// 4. Changing the app broke its signature, and Apple chips refuse to open an app without one
run('codesign', '--force', '--deep', '--sign', '-', app)
console.log('Built', version, app)
