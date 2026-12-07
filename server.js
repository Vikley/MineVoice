const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let posicoes = {};

// Recebe coordenadas do Add-on do Minecraft
app.post('/posicao', (req, res) => {
  const { nick, x, y, z } = req.body;
  if (nick) {
    posicoes[nick.toLowerCase()] = { x, y, z, atualizado: Date.now() };
    io.emit('atualizar_posicoes', posicoes);
  }
  res.sendStatus(200);
});

// Conecta o áudio dos jogadores
io.on('connection', (socket) => {
  socket.on('entrar_sala', (nick) => {
    socket.nick = nick.toLowerCase();
    socket.emit('atualizar_posicoes', posicoes);
  });

  socket.on('audio', (dados) => {
    if (socket.nick) {
      socket.broadcast.emit('audio_recebido', {
        de: socket.nick,
        audio: dados
      });
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Servidor MineVoice rodando na porta ' + PORT));
      
