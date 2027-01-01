// Writes the version into files of a built game.
const fs = require('node:fs')
const {execFileSync} = require('node:child_process')

// Only the release pipeline raises the number in package.json, so a build at home takes the latest release it knows.
function newestVersion() {
  const own = require('./package.json').version
  let tags = ''
  try { tags = execFileSync('git', ['tag', '--list', 'v*.*.*'], {cwd:__dirname,encoding:'utf8',stdio:['ignore','pipe','ignore']}) } catch {} // no git here

  const released = tags.split('\n').filter(tag => /^v\d+\.\d+\.\d+$/.test(tag)).map(tag => tag.slice(1))
  return [own, ...released].sort((a, b) => a.localeCompare(b, 'en', {numeric:true})).at(-1)
}
const version = newestVersion()

module.exports = (...files) => {
  for (const file of files) {
    const stamped = fs.readFileSync(file, 'utf8').replace(/("version": "|SaTa Rush (?:<small>)?)\d+\.\d+\.\d+/g, `$1${version}`)
    if (!stamped.includes(version)) throw Error('No version to stamp in ' + file)
    fs.writeFileSync(file, stamped)
  }
  return version
}
