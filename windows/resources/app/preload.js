const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', { host: (name,limit) => ipcRenderer.invoke('host', name,limit), stopHost: () => ipcRenderer.invoke('stop'), find: () => ipcRenderer.invoke('find') });
