// Cầu nối duy nhất giữa UI và Node. contextIsolation bật nên renderer chỉ thấy đúng các hàm ở đây —
// Client Secret và token Google không bao giờ lọt vào renderer.

const { contextBridge, ipcRenderer } = require('electron');

const listen = (channel) => (cb) => {
  const handler = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('api', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  saveTemplates: (templates) => ipcRenderer.invoke('templates:save', templates),
  resetTemplates: () => ipcRenderer.invoke('templates:reset'),

  login: () => ipcRenderer.invoke('auth:login'),
  switchAccount: (email) => ipcRenderer.invoke('auth:switch', email),
  detectSmtp: (email) => ipcRenderer.invoke('smtp:detect', email),
  addSmtp: (input) => ipcRenderer.invoke('smtp:add', input),
  getSmtp: (email) => ipcRenderer.invoke('smtp:get', email),
  logout: (email) => ipcRenderer.invoke('auth:logout', email),

  sendMails: (mails) => ipcRenderer.invoke('mail:send', { mails }),
  cancelSend: () => ipcRenderer.invoke('mail:cancel'),

  openExternal: (url) => ipcRenderer.invoke('shell:open', url),
  getLogo: () => ipcRenderer.invoke('logo:get'),

  onProgress: listen('mail:progress'),
  onAuthExpired: listen('auth:expired'),

  getUpdate: () => ipcRenderer.invoke('update:get'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdate: listen('update:status'),
});
