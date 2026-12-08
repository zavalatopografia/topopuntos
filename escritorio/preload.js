// Lo único que la app web sabe del programa de escritorio: que corre en él, en qué sistema y qué versión es.
// (la app no recibe acceso a los archivos ni a nada más de la computadora)
'use strict';
const { contextBridge } = require('electron');
const version = (process.argv.find(a => a.startsWith('--bajada-version=')) || '').split('=')[1] || '';
contextBridge.exposeInMainWorld('Escritorio', { plataforma: process.platform, version: version });
