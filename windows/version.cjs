// Writes the version from package.json into files of a built game.
const fs = require('node:fs')
const {version} = require('./package.json')

module.exports = (...files) => {
  for (const file of files) {
    const stamped = fs.readFileSync(file, 'utf8').replace(/("version": "|SaTa Rush (?:<small>)?)\d+\.\d+\.\d+/g, `$1${version}`)
    if (!stamped.includes(version)) throw Error('No version to stamp in ' + file)
    fs.writeFileSync(file, stamped)
  }
  return version
}
