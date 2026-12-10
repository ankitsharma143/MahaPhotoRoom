const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('mahaDesktop', {
  platform: process.platform,
  runtime: 'electron'
});
