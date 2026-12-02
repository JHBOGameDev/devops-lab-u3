const express = require('express');

const app = express();

app.disable('x-powered-by');

app.get('/', (req, res) => {
  res.send('Hola DevOps - Laboratorio U2');
});

// Endpoint de salud: lo usan los orquestadores y el monitoreo
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

module.exports = app;
