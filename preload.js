const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  list: () => ipcRenderer.invoke('accounts:list'),
  add: () => ipcRenderer.invoke('account:add'),
  rename: (id, name) => ipcRenderer.invoke('account:rename', id, name),
  remove: (id) => ipcRenderer.invoke('account:remove', id),
  check: (id) => ipcRenderer.invoke('account:check', id),
  checkAll: () => ipcRenderer.invoke('account:checkAll'),
  switchTo: (id) => ipcRenderer.invoke('account:switch', id),
  loginDone: () => ipcRenderer.invoke('account:login-done'),
  onChanged: (cb) => ipcRenderer.on('accounts:changed', () => cb())
});
