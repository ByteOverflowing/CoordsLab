const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  startEngine: (variant) => ipcRenderer.invoke('engine:start', variant),
  sendEngine: (command) => ipcRenderer.send('engine:send', command),
  onEngineLine: (callback) => {
    ipcRenderer.on('engine:line', (_event, line) => callback(line));
  },
  soundBytes: (name) => ipcRenderer.invoke('sounds:bytes', name),
  onEngineExit: (callback) => {
    ipcRenderer.on('engine:exit', () => callback());
  },
  loadSounds: () => ipcRenderer.invoke('sounds:load'),
  storeGet: (key) => ipcRenderer.invoke('store:get', key),
  storeSet: (key, value) => ipcRenderer.invoke('store:set', key, value),
  lanAddresses: () => ipcRenderer.invoke('lan:addresses'),
  lanHubStart: (port) => ipcRenderer.invoke('lan:hub-start', port),
  lanHubStop: () => ipcRenderer.send('lan:hub-stop'),
  lanHubSend: (target, msg) => ipcRenderer.send('lan:hub-send', target, msg),
  lanHubKick: (id) => ipcRenderer.send('lan:hub-kick', id),
  lanConnect: (url) => ipcRenderer.invoke('lan:connect', url),
  lanClientSend: (msg) => ipcRenderer.send('lan:client-send', msg),
  lanDisconnect: () => ipcRenderer.send('lan:disconnect'),
  onLanHubEvent: (callback) => {
    ipcRenderer.on('lan:hub-event', (_event, payload) => callback(payload));
  },
  onLanClientEvent: (callback) => {
    ipcRenderer.on('lan:client-event', (_event, payload) => callback(payload));
  },
  mastersExplore: (fen, db, options) => ipcRenderer.invoke('masters:explore', fen, db, options),
  lichessStatus: () => ipcRenderer.invoke('lichess:status'),
  lichessLogin: () => ipcRenderer.invoke('lichess:login'),
  lichessLogout: () => ipcRenderer.invoke('lichess:logout'),
  lichessUserGames: (options) => ipcRenderer.invoke('lichess:userGames', options),
  lichessExplorer: (db, fen) => ipcRenderer.invoke('lichess:explorer', db, fen),
  playersTop: (perf) => ipcRenderer.invoke('players:top', perf),
  playersUser: (id) => ipcRenderer.invoke('players:user', id),
  playersSearch: (query) => ipcRenderer.invoke('players:search', query),
  broadcastTop: (page) => ipcRenderer.invoke('broadcast:top', page),
  broadcastSearch: (query) => ipcRenderer.invoke('broadcast:search', query),
  broadcastTour: (id) => ipcRenderer.invoke('broadcast:tour', id),
  broadcastRound: (id) => ipcRenderer.invoke('broadcast:round', id),
  broadcastPgn: (id) => ipcRenderer.invoke('broadcast:pgn', id),
  lichessSeek: (params) => ipcRenderer.send('lichess:seek', params),
  lichessCancelSeek: () => ipcRenderer.send('lichess:cancel-seek'),
  lichessOpenGame: (id) => ipcRenderer.send('lichess:open-game', id),
  lichessMove: (id, uci) => ipcRenderer.invoke('lichess:move', id, uci),
  lichessResign: (id) => ipcRenderer.invoke('lichess:resign', id),
  lichessAbort: (id) => ipcRenderer.invoke('lichess:abort', id),
  lichessDraw: (id, answer) => ipcRenderer.invoke('lichess:draw', id, answer),
  onLichessEvent: (channel, callback) => {
    ipcRenderer.on(`lichess:${channel}`, (_event, payload) => callback(payload));
  },
  puzzlesBatch: (options) => ipcRenderer.invoke('puzzles:batch', options),
  bundledRepertoires: () => ipcRenderer.invoke('bundled:repertoires'),
  openPgnFiles: () => ipcRenderer.invoke('dialog:openPgn'),
});
