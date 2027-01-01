// Supply an extracted Windows 3.9 release or run with the installed Windows Electron runtime.
const fs = require('node:fs')
const path = require('node:path')
const stampVersion = require('./version.cjs')
const runtime = process.argv[2] ? path.resolve(process.argv[2]) : path.dirname(require('electron'))
const out = path.join(__dirname, 'dist', 'SaTa Rush')
const electron = fs.existsSync(path.join(runtime, 'electron.exe'))
const exe = electron ? 'electron.exe' : 'SaTa Rush.exe'
if (!fs.existsSync(path.join(runtime, exe))) throw Error('Expected a Windows Electron runtime or extracted Windows 3.9 game.')
if (fs.existsSync(out)) throw Error('Move the existing dist/SaTa Rush folder before building again.')
if (out.startsWith(runtime + path.sep)) throw Error('Choose a separate runtime directory.')
fs.mkdirSync(out, {recursive:true})
for (const item of fs.readdirSync(runtime)) {
  if (['resources','QA','README.txt','Handling-3.6.md','readme.txt'].includes(item)) continue
  fs.cpSync(path.join(runtime, item), path.join(out, item === exe ? 'SaTa Rush.exe' : item), {recursive:true})
}
fs.cpSync(path.join(__dirname, 'resources'), path.join(out, 'resources'), {recursive:true})
fs.cpSync(path.join(__dirname, 'QA'), path.join(out, 'QA'), {recursive:true,filter:src=>!src.endsWith('.jpg')})
fs.copyFileSync(path.join(__dirname, 'Portable-guide.txt'), path.join(out, 'README.txt'))
const version = stampVersion(...['resources/app/package.json','resources/app/game/index.html','README.txt'].map(file => path.join(out, file)))
fs.copyFileSync(path.join(__dirname, 'Handling-3.6.md'), path.join(out, 'Handling-3.6.md'))
console.log('Built',version,out)
