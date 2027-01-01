// Run the game in a desktop browser without installing Electron.
const path = require('node:path')
const net = require('./resources/app/server.js')
const http = net.serve(path.join(__dirname, 'resources/app/game'))
net.listen(http, 0, '127.0.0.1').then(port => {
  console.log('Open http://127.0.0.1:' + port + '/ in your browser. Press Ctrl+C to stop.')
}).catch(err => { console.error(err); process.exitCode = 1 })
