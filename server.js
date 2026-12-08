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
let falandoAgora = {}; // Guarda quem está falando: { nick: timestamp }
let salas = {}; // Guarda { codigoSala: { senha, membros: { socketId: nick } } }

// Recebe coordenadas do Add-on do Minecraft e devolve quem está falando
app.post('/posicao', (req, res) => {
  const { nick, x, y, z } = req.body;
  const agora = Date.now();

  if (nick) {
    posicoes[nick.toLowerCase()] = { x, y, z, atualizado: agora };
    io.emit('atualizar_posicoes', posicoes);
  }

  // Filtra apenas quem falou nos últimos 1.5 segundos
  const ativos = [];
  for (const [jogador, tempo] of Object.entries(falandoAgora)) {
    if (agora - tempo < 1500) {
      ativos.push(jogador);
    } else {
      delete falandoAgora[jogador];
    }
  }

  res.json({ falando: ativos });
});

io.on('connection', (socket) => {
  // Criar ou Entrar em Sala Privada com Senha
  socket.on('entrar_sala', ({ nick, sala, senha, modo }) => {
    if (!nick || !sala || !senha) {
      return socket.emit('erro_sala', 'Preencha seu Nick, Código da Sala e Senha!');
    }

    const nickLimpo = nick.trim();
    const salaId = sala.trim().toLowerCase();

    if (modo === 'criar') {
      if (salas[salaId]) {
        return socket.emit('erro_sala', 'Essa sala já existe! Escolha outro código ou clique em Entrar.');
      }
      salas[salaId] = { senha, membros: {} };
    } else {
      if (!salas[salaId]) {
        return socket.emit('erro_sala', 'Sala não encontrada! Verifique o código ou crie uma nova.');
      }
      if (salas[salaId].senha !== senha) {
        return socket.emit('erro_sala', 'Senha incorreta!');
      }
    }

    socket.nick = nickLimpo;
    socket.nickLower = nickLimpo.toLowerCase();
    socket.salaId = salaId;

    socket.join(salaId);
    salas[salaId].membros[socket.id] = nickLimpo;

    socket.emit('sala_conectada', { sala: salaId, nick: nickLimpo });
    io.to(salaId).emit('lista_membros', Object.values(salas[salaId].membros));
    socket.emit('atualizar_posicoes', posicoes);
  });

  // Transmite áudio APENAS para quem está dentro da mesma sala privada
  socket.on('audio', (dados) => {
    if (socket.nickLower && socket.salaId) {
      falandoAgora[socket.nickLower] = Date.now();
      socket.to(socket.salaId).emit('audio_recebido', {
        de: socket.nickLower,
        nickOriginal: socket.nick,
        audio: dados
      });
      io.to(socket.salaId).emit('jogador_falando', socket.nickLower);
    }
  });

  socket.on('disconnect', () => {
    if (socket.salaId && salas[socket.salaId]) {
      delete salas[socket.salaId].membros[socket.id];
      const restantes = Object.values(salas[socket.salaId].membros);
      if (restantes.length === 0) {
        delete salas[socket.salaId]; // Apaga sala vazia automaticamente
      } else {
        io.to(socket.salaId).emit('lista_membros', restantes);
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Servidor MineVoice rodando na porta ' + PORT));
