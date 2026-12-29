const express = require('express');
const cookieParser = require('cookie-parser');
const crypto = require('node:crypto');
const http = require('node:http');
const path = require('node:path');
const { Server } = require('socket.io');
const { banco, hashSenha, normalizar, agora } = require('./db');

const app = express();
const PORTA = 3000;

app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

function criarSessao(res, usuarioId) {
  const token = crypto.randomBytes(24).toString('hex');
  banco.prepare('INSERT INTO sessoes (token, usuario_id, criado_em) VALUES (?, ?, ?)').run(token, usuarioId, agora());
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

function usuarioLogado(req) {
  const token = req.cookies.token;
  if (!token) return null;
  const sessao = banco.prepare('SELECT * FROM sessoes WHERE token = ?').get(token);
  if (!sessao) return null;
  const usuario = banco.prepare('SELECT * FROM usuarios WHERE id = ?').get(sessao.usuario_id);
  return usuario || null;
}

function exigirLogin(req, res, proximo) {
  const usuario = usuarioLogado(req);
  if (!usuario) {
    return res.status(401).json({ erro: 'Você precisa entrar na sua conta.' });
  }
  req.usuario = usuario;
  proximo();
}

function exigirAdmin(req, res, proximo) {
  if (req.usuario.papel !== 'admin') {
    return res.status(403).json({ erro: 'Apenas a administração pode fazer isso.' });
  }
  proximo();
}

function dadosUsuario(usuario) {
  const aluno = usuario.aluno_id
    ? banco.prepare('SELECT curso, classe, sala, periodo FROM alunos WHERE id = ?').get(usuario.aluno_id)
    : null;
  return {
    id: usuario.id,
    nome: usuario.nome,
    nome_usuario: usuario.nome_usuario,
    papel: usuario.papel,
    bio: usuario.bio,
    aluno: aluno || null
  };
}

function notificar(usuarioId, texto) {
  banco.prepare('INSERT INTO notificacoes (usuario_id, texto, criado_em) VALUES (?, ?, ?)').run(usuarioId, texto, agora());
}

function mesmaTurma(usuarioA, usuarioB) {
  if (!usuarioA.aluno_id || !usuarioB.aluno_id) return false;
  const alunoA = banco.prepare('SELECT curso, classe, sala, periodo FROM alunos WHERE id = ?').get(usuarioA.aluno_id);
  const alunoB = banco.prepare('SELECT curso, classe, sala, periodo FROM alunos WHERE id = ?').get(usuarioB.aluno_id);
  if (!alunoA || !alunoB) return false;

  return normalizar(alunoA.curso) === normalizar(alunoB.curso) &&
         normalizar(alunoA.classe) === normalizar(alunoB.classe) &&
         normalizar(alunoA.sala) === normalizar(alunoB.sala) &&
         normalizar(alunoA.periodo) === normalizar(alunoB.periodo);
}

function saoAmigos(idA, idB) {
  const amizade = banco.prepare(`
    SELECT id FROM amizades
    WHERE status = 'aceita'
      AND ((solicitante_id = ? AND destinatario_id = ?) OR (solicitante_id = ? AND destinatario_id = ?))
  `).get(idA, idB, idB, idA);
  return !!amizade;
}

function podeTrocarMensagens(usuarioA, usuarioB) {
  return mesmaTurma(usuarioA, usuarioB) || saoAmigos(usuarioA.id, usuarioB.id);
}

function avisarTodos() {
  io.emit('atualizar');
}

app.get('/api/base/opcoes', (req, res) => {
  function valores(coluna) {

    return banco.prepare(`SELECT DISTINCT ${coluna} AS valor FROM alunos WHERE ativo = 1 ORDER BY valor`).all().map((linha) => linha.valor);
  }
  res.json({
    cursos: valores('curso'),
    classes: valores('classe'),
    salas: valores('sala'),
    periodos: valores('periodo')
  });
});

app.post('/api/cadastro', (req, res) => {
  const corpo = req.body;
  const obrigatorios = ['primeiro_nome', 'ultimo_nome', 'curso', 'sala', 'periodo', 'classe', 'nome_usuario', 'senha'];
  for (const campo of obrigatorios) {
    if (!corpo[campo] || String(corpo[campo]).trim() === '') {
      return res.status(400).json({ erro: 'Preencha todos os campos.' });
    }
  }

  const nomeUsuario = String(corpo.nome_usuario).trim().toLowerCase();
  if (!/^[a-z0-9._]{3,20}$/.test(nomeUsuario)) {
    return res.status(400).json({ erro: 'O nome de usuário deve ter de 3 a 20 caracteres (letras sem acento, números, ponto ou underline).' });
  }
  if (String(corpo.senha).length < 6) {
    return res.status(400).json({ erro: 'A senha precisa ter pelo menos 6 caracteres.' });
  }
  if (banco.prepare('SELECT id FROM usuarios WHERE nome_usuario = ?').get(nomeUsuario)) {
    return res.status(400).json({ erro: 'Esse nome de usuário já existe. Escolha outro.' });
  }

  const alunos = banco.prepare('SELECT * FROM alunos WHERE ativo = 1 AND reivindicado = 0').all();

  const iguais = alunos.filter((aluno) =>
    normalizar(aluno.primeiro_nome) === normalizar(corpo.primeiro_nome) &&
    normalizar(aluno.ultimo_nome) === normalizar(corpo.ultimo_nome) &&
    normalizar(aluno.curso) === normalizar(corpo.curso) &&
    normalizar(aluno.sala) === normalizar(corpo.sala) &&
    normalizar(aluno.periodo) === normalizar(corpo.periodo) &&
    normalizar(aluno.classe) === normalizar(corpo.classe)
  );

  if (iguais.length === 0) {
    return res.status(400).json({ erro: 'Não encontramos nenhum aluno com esses dados na base da escola. Confira se digitou tudo certinho ou fale com a coordenação.' });
  }
  if (iguais.length > 1) {
    return res.status(400).json({ erro: 'Encontramos mais de um aluno com esses dados. Procure a coordenação para liberar seu cadastro.' });
  }

  const aluno = iguais[0];
  const nome = aluno.primeiro_nome + ' ' + aluno.ultimo_nome;

  const resultado = banco.prepare(`
    INSERT INTO usuarios (aluno_id, nome, nome_usuario, senha_hash, papel, bio, criado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(aluno.id, nome, nomeUsuario, hashSenha(String(corpo.senha)), 'aluno', '', agora());

  banco.prepare('UPDATE alunos SET reivindicado = 1 WHERE id = ?').run(aluno.id);

  criarSessao(res, Number(resultado.lastInsertRowid));
  res.json({ ok: true });
});

app.post('/api/login', (req, res) => {
  const nomeUsuario = String(req.body.nome_usuario || '').trim().toLowerCase();
  const senha = String(req.body.senha || '');
  const usuario = banco.prepare('SELECT * FROM usuarios WHERE nome_usuario = ?').get(nomeUsuario);

  if (!usuario || usuario.senha_hash !== hashSenha(senha)) {
    return res.status(400).json({ erro: 'Usuário ou senha incorretos.' });
  }

  criarSessao(res, usuario.id);
  res.json({ ok: true, papel: usuario.papel });
});

app.post('/api/sair', (req, res) => {
  if (req.cookies.token) {
    banco.prepare('DELETE FROM sessoes WHERE token = ?').run(req.cookies.token);
  }
  res.clearCookie('token');
  res.json({ ok: true });
});

app.get('/api/eu', exigirLogin, (req, res) => {
  const dados = dadosUsuario(req.usuario);

  dados.total_seguidores = banco.prepare('SELECT COUNT(*) AS total FROM seguidores WHERE seguido_id = ?').get(req.usuario.id).total;
  dados.total_seguindo = banco.prepare('SELECT COUNT(*) AS total FROM seguidores WHERE seguidor_id = ?').get(req.usuario.id).total;
  res.json(dados);
});

app.get('/api/posts', exigirLogin, (req, res) => {
  const posts = banco.prepare(`
    SELECT
      p.id, p.texto, p.criado_em, p.usuario_id AS autor_id,
      u.nome AS autor_nome, u.nome_usuario AS autor_usuario,
      al.curso, al.classe, al.sala, al.periodo,
      (SELECT COUNT(*) FROM curtidas c WHERE c.post_id = p.id) AS total_curtidas,
      (SELECT COUNT(*) FROM comentarios cm WHERE cm.post_id = p.id) AS total_comentarios,
      (SELECT COUNT(*) FROM curtidas c2 WHERE c2.post_id = p.id AND c2.usuario_id = ?) AS curti_eu
    FROM posts p
    JOIN usuarios u ON u.id = p.usuario_id
    LEFT JOIN alunos al ON al.id = u.aluno_id
    ORDER BY p.id DESC
  `).all(req.usuario.id);
  res.json(posts);
});

app.post('/api/posts', exigirLogin, (req, res) => {
  const texto = String(req.body.texto || '').trim();
  if (texto === '') return res.status(400).json({ erro: 'Escreva alguma coisa antes de publicar.' });
  if (texto.length > 2000) return res.status(400).json({ erro: 'O post é muito longo (máximo 2000 caracteres).' });

  banco.prepare('INSERT INTO posts (usuario_id, texto, criado_em) VALUES (?, ?, ?)').run(req.usuario.id, texto, agora());
  avisarTodos();
  res.json({ ok: true });
});

app.post('/api/posts/:id/curtir', exigirLogin, (req, res) => {
  const post = banco.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
  if (!post) return res.status(404).json({ erro: 'Post não encontrado.' });

  const curtida = banco.prepare('SELECT * FROM curtidas WHERE post_id = ? AND usuario_id = ?').get(post.id, req.usuario.id);

  if (curtida) {
    banco.prepare('DELETE FROM curtidas WHERE id = ?').run(curtida.id);
  } else {
    banco.prepare('INSERT INTO curtidas (post_id, usuario_id) VALUES (?, ?)').run(post.id, req.usuario.id);
    if (post.usuario_id !== req.usuario.id) {
      notificar(post.usuario_id, req.usuario.nome + ' curtiu seu post.');
    }
  }

  const total = banco.prepare('SELECT COUNT(*) AS total FROM curtidas WHERE post_id = ?').get(post.id).total;
  avisarTodos();
  res.json({ total_curtidas: total, curti_eu: !curtida });
});

app.get('/api/posts/:id/comentarios', exigirLogin, (req, res) => {
  const comentarios = banco.prepare(`
    SELECT c.id, c.texto, c.criado_em, c.usuario_id AS autor_id,
      u.nome AS autor_nome, u.nome_usuario AS autor_usuario
    FROM comentarios c
    JOIN usuarios u ON u.id = c.usuario_id
    WHERE c.post_id = ?
    ORDER BY c.id ASC
  `).all(req.params.id);
  res.json(comentarios);
});

app.post('/api/posts/:id/comentarios', exigirLogin, (req, res) => {
  const post = banco.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
  if (!post) return res.status(404).json({ erro: 'Post não encontrado.' });

  const texto = String(req.body.texto || '').trim();
  if (texto === '') return res.status(400).json({ erro: 'Escreva um comentário.' });

  banco.prepare('INSERT INTO comentarios (post_id, usuario_id, texto, criado_em) VALUES (?, ?, ?, ?)').run(post.id, req.usuario.id, texto, agora());
  if (post.usuario_id !== req.usuario.id) {
    notificar(post.usuario_id, req.usuario.nome + ' comentou no seu post.');
  }
  avisarTodos();
  res.json({ ok: true });
});

app.delete('/api/posts/:id', exigirLogin, (req, res) => {
  const post = banco.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
  if (!post) return res.status(404).json({ erro: 'Post não encontrado.' });
  if (post.usuario_id !== req.usuario.id && req.usuario.papel !== 'admin') {
    return res.status(403).json({ erro: 'Você só pode apagar os seus posts.' });
  }

  banco.prepare('DELETE FROM curtidas WHERE post_id = ?').run(post.id);
  banco.prepare('DELETE FROM comentarios WHERE post_id = ?').run(post.id);
  banco.prepare('DELETE FROM denuncias WHERE post_id = ?').run(post.id);
  banco.prepare('DELETE FROM posts WHERE id = ?').run(post.id);
  avisarTodos();
  res.json({ ok: true });
});

app.post('/api/posts/:id/denunciar', exigirLogin, (req, res) => {
  const post = banco.prepare('SELECT id FROM posts WHERE id = ?').get(req.params.id);
  if (!post) return res.status(404).json({ erro: 'Post não encontrado.' });

  const motivo = String(req.body.motivo || '').trim();
  if (motivo === '') return res.status(400).json({ erro: 'Explique o motivo da denúncia.' });

  banco.prepare('INSERT INTO denuncias (denunciante_id, post_id, motivo, criado_em) VALUES (?, ?, ?, ?)').run(req.usuario.id, post.id, motivo, agora());
  avisarTodos();
  res.json({ ok: true });
});

app.get('/api/pessoas', exigirLogin, (req, res) => {
  const pessoas = banco.prepare(`
    SELECT u.id, u.nome, u.nome_usuario, u.bio,
      al.curso, al.classe, al.sala, al.periodo,
      (SELECT COUNT(*) FROM seguidores s WHERE s.seguido_id = u.id) AS total_seguidores,
      (SELECT COUNT(*) FROM posts p WHERE p.usuario_id = u.id) AS total_posts,
      (SELECT COUNT(*) FROM seguidores s2 WHERE s2.seguidor_id = ? AND s2.seguido_id = u.id) AS sigo_eu
    FROM usuarios u
    LEFT JOIN alunos al ON al.id = u.aluno_id
    WHERE u.papel = 'aluno' AND u.id != ?
    ORDER BY u.nome
  `).all(req.usuario.id, req.usuario.id);

  const meuAluno = req.usuario.aluno_id
    ? banco.prepare('SELECT curso, classe, sala, periodo FROM alunos WHERE id = ?').get(req.usuario.aluno_id)
    : null;

  for (const pessoa of pessoas) {

    pessoa.mesma_turma = !!(meuAluno &&
      normalizar(pessoa.curso) === normalizar(meuAluno.curso) &&
      normalizar(pessoa.classe) === normalizar(meuAluno.classe) &&
      normalizar(pessoa.sala) === normalizar(meuAluno.sala) &&
      normalizar(pessoa.periodo) === normalizar(meuAluno.periodo));

    const amizade = banco.prepare(`
      SELECT * FROM amizades
      WHERE (solicitante_id = ? AND destinatario_id = ?) OR (solicitante_id = ? AND destinatario_id = ?)
    `).get(req.usuario.id, pessoa.id, pessoa.id, req.usuario.id);

    pessoa.amizade_id = amizade ? amizade.id : null;
    pessoa.amizade_status = 'nenhuma';
    if (amizade) {
      if (amizade.status === 'aceita') {
        pessoa.amizade_status = 'amigos';
      } else if (amizade.solicitante_id === req.usuario.id) {
        pessoa.amizade_status = 'pendente_enviada';
      } else {
        pessoa.amizade_status = 'pendente_recebida';
      }
    }

    pessoa.pode_mensagem = pessoa.mesma_turma || pessoa.amizade_status === 'amigos';
  }

  res.json(pessoas);
});

app.post('/api/pessoas/:id/amizade', exigirLogin, (req, res) => {
  const alvoId = Number(req.params.id);
  if (alvoId === req.usuario.id) return res.status(400).json({ erro: 'Você não pode adicionar a si mesmo.' });
  const alvo = banco.prepare('SELECT * FROM usuarios WHERE id = ?').get(alvoId);
  if (!alvo) return res.status(404).json({ erro: 'Usuário não encontrado.' });

  const existente = banco.prepare(`
    SELECT * FROM amizades
    WHERE (solicitante_id = ? AND destinatario_id = ?) OR (solicitante_id = ? AND destinatario_id = ?)
  `).get(req.usuario.id, alvoId, alvoId, req.usuario.id);

  if (existente) {

    if (existente.status === 'pendente' && existente.destinatario_id === req.usuario.id) {
      banco.prepare("UPDATE amizades SET status = 'aceita', respondido_em = ? WHERE id = ?").run(agora(), existente.id);
      notificar(alvoId, req.usuario.nome + ' aceitou seu pedido de amizade.');
      avisarTodos();
      return res.json({ ok: true, status: 'amigos' });
    }
    if (existente.status === 'aceita') return res.status(400).json({ erro: 'Vocês já são amigos.' });
    return res.status(400).json({ erro: 'Você já enviou um pedido de amizade para essa pessoa.' });
  }

  banco.prepare("INSERT INTO amizades (solicitante_id, destinatario_id, status, criado_em) VALUES (?, ?, 'pendente', ?)").run(req.usuario.id, alvoId, agora());
  notificar(alvoId, req.usuario.nome + ' enviou um pedido de amizade.');
  avisarTodos();
  res.json({ ok: true, status: 'pendente_enviada' });
});

app.post('/api/amizades/:id/aceitar', exigirLogin, (req, res) => {
  const amizade = banco.prepare('SELECT * FROM amizades WHERE id = ?').get(req.params.id);
  if (!amizade) return res.status(404).json({ erro: 'Pedido não encontrado.' });
  if (amizade.destinatario_id !== req.usuario.id) return res.status(403).json({ erro: 'Só quem recebeu o pedido pode aceitar.' });
  if (amizade.status !== 'pendente') return res.status(400).json({ erro: 'Esse pedido já foi respondido.' });

  banco.prepare("UPDATE amizades SET status = 'aceita', respondido_em = ? WHERE id = ?").run(agora(), amizade.id);
  notificar(amizade.solicitante_id, req.usuario.nome + ' aceitou seu pedido de amizade.');
  avisarTodos();
  res.json({ ok: true });
});

app.post('/api/amizades/:id/recusar', exigirLogin, (req, res) => {
  const amizade = banco.prepare('SELECT * FROM amizades WHERE id = ?').get(req.params.id);
  if (!amizade) return res.status(404).json({ erro: 'Pedido não encontrado.' });
  if (amizade.destinatario_id !== req.usuario.id) return res.status(403).json({ erro: 'Só quem recebeu o pedido pode recusar.' });

  banco.prepare('DELETE FROM amizades WHERE id = ?').run(amizade.id);
  avisarTodos();
  res.json({ ok: true });
});

app.post('/api/pessoas/:id/seguir', exigirLogin, (req, res) => {
  const alvoId = Number(req.params.id);
  if (alvoId === req.usuario.id) return res.status(400).json({ erro: 'Você não pode seguir a si mesmo.' });
  const alvo = banco.prepare('SELECT * FROM usuarios WHERE id = ?').get(alvoId);
  if (!alvo) return res.status(404).json({ erro: 'Usuário não encontrado.' });

  const seguindo = banco.prepare('SELECT * FROM seguidores WHERE seguidor_id = ? AND seguido_id = ?').get(req.usuario.id, alvoId);

  if (seguindo) {
    banco.prepare('DELETE FROM seguidores WHERE id = ?').run(seguindo.id);
  } else {
    banco.prepare('INSERT INTO seguidores (seguidor_id, seguido_id) VALUES (?, ?)').run(req.usuario.id, alvoId);
    notificar(alvoId, req.usuario.nome + ' começou a te seguir.');
  }

  const total = banco.prepare('SELECT COUNT(*) AS total FROM seguidores WHERE seguido_id = ?').get(alvoId).total;
  avisarTodos();
  res.json({ seguindo: !seguindo, total_seguidores: total });
});

app.get('/api/notificacoes', exigirLogin, (req, res) => {
  const lista = banco.prepare('SELECT * FROM notificacoes WHERE usuario_id = ? ORDER BY id DESC LIMIT 50').all(req.usuario.id);
  res.json(lista);
});

app.post('/api/notificacoes/lidas', exigirLogin, (req, res) => {
  banco.prepare('UPDATE notificacoes SET lida = 1 WHERE usuario_id = ?').run(req.usuario.id);
  res.json({ ok: true });
});

app.get('/api/comunicados', exigirLogin, (req, res) => {
  const lista = banco.prepare(`
    SELECT c.id, c.titulo, c.texto, c.criado_em, u.nome AS autor_nome, cd.lido
    FROM comunicados_destinatarios cd
    JOIN comunicados c ON c.id = cd.comunicado_id
    JOIN usuarios u ON u.id = c.autor_id
    WHERE cd.usuario_id = ?
    ORDER BY c.id DESC
  `).all(req.usuario.id);
  res.json(lista);
});

app.post('/api/comunicados/:id/lido', exigirLogin, (req, res) => {
  banco.prepare('UPDATE comunicados_destinatarios SET lido = 1 WHERE comunicado_id = ? AND usuario_id = ?').run(req.params.id, req.usuario.id);
  avisarTodos();
  res.json({ ok: true });
});

app.get('/api/mensagens', exigirLogin, (req, res) => {
  const eu = req.usuario.id;
  const minhas = banco.prepare('SELECT * FROM mensagens WHERE de_id = ? OR para_id = ? ORDER BY id DESC').all(eu, eu);

  const conversas = [];
  const jaVistos = new Set();

  for (const mensagem of minhas) {
    const outroId = mensagem.de_id === eu ? mensagem.para_id : mensagem.de_id;
    if (jaVistos.has(outroId)) continue;
    jaVistos.add(outroId);

    const outro = banco.prepare('SELECT id, nome, nome_usuario FROM usuarios WHERE id = ?').get(outroId);
    if (!outro) continue;

    const naoLidas = banco.prepare('SELECT COUNT(*) AS total FROM mensagens WHERE de_id = ? AND para_id = ? AND lida = 0').get(outroId, eu).total;

    conversas.push({
      usuario_id: outro.id,
      nome: outro.nome,
      nome_usuario: outro.nome_usuario,
      ultima_mensagem: mensagem.texto,
      ultima_em: mensagem.criado_em,
      nao_lidas: naoLidas
    });
  }

  res.json(conversas);
});

app.get('/api/mensagens/:id', exigirLogin, (req, res) => {
  const eu = req.usuario.id;
  const outroId = Number(req.params.id);
  const outro = banco.prepare('SELECT * FROM usuarios WHERE id = ?').get(outroId);
  if (!outro) return res.status(404).json({ erro: 'Usuário não encontrado.' });

  if (!podeTrocarMensagens(req.usuario, outro)) {
    return res.status(403).json({ erro: 'Você só pode conversar com colegas da mesma turma ou com amigos. Envie um pedido de amizade primeiro.' });
  }

  banco.prepare('UPDATE mensagens SET lida = 1 WHERE de_id = ? AND para_id = ?').run(outroId, eu);

  const mensagens = banco.prepare(`
    SELECT id, de_id, para_id, texto, lida, criado_em
    FROM mensagens
    WHERE (de_id = ? AND para_id = ?) OR (de_id = ? AND para_id = ?)
    ORDER BY id ASC
  `).all(eu, outroId, outroId, eu);

  res.json({ outro, mensagens });
});

app.post('/api/mensagens/:id', exigirLogin, (req, res) => {
  const eu = req.usuario.id;
  const outroId = Number(req.params.id);
  const outro = banco.prepare('SELECT * FROM usuarios WHERE id = ?').get(outroId);
  if (!outro) return res.status(404).json({ erro: 'Usuário não encontrado.' });

  if (!podeTrocarMensagens(req.usuario, outro)) {
    return res.status(403).json({ erro: 'Você só pode enviar mensagens para colegas da mesma turma ou para amigos. Envie um pedido de amizade primeiro.' });
  }

  const texto = String(req.body.texto || '').trim();
  if (texto === '') return res.status(400).json({ erro: 'Escreva uma mensagem.' });

  banco.prepare('INSERT INTO mensagens (de_id, para_id, texto, criado_em) VALUES (?, ?, ?, ?)').run(eu, outroId, texto, agora());
  avisarTodos();
  res.json({ ok: true });
});

app.post('/api/admin/comunicados', exigirLogin, exigirAdmin, (req, res) => {
  const titulo = String(req.body.titulo || '').trim();
  const texto = String(req.body.texto || '').trim();
  const tipo = String(req.body.tipo_publico || '');
  const valor = req.body.valor_publico !== undefined && req.body.valor_publico !== null ? String(req.body.valor_publico).trim() : '';

  if (titulo === '' || texto === '') return res.status(400).json({ erro: 'Preencha o título e o texto do comunicado.' });
  if (!['todos', 'curso', 'classe', 'sala', 'periodo', 'pessoa'].includes(tipo)) return res.status(400).json({ erro: 'Tipo de público inválido.' });

  let destinatarios = [];

  if (tipo === 'todos') {
    destinatarios = banco.prepare('SELECT id FROM usuarios').all();
  } else if (tipo === 'pessoa') {
    const usuario = banco.prepare('SELECT id FROM usuarios WHERE id = ?').get(Number(valor));
    if (usuario) destinatarios = [usuario];
  } else {

    const colunas = { curso: 'al.curso', classe: 'al.classe', sala: 'al.sala', periodo: 'al.periodo' };
    const coluna = colunas[tipo];
    destinatarios = banco.prepare(`
      SELECT u.id FROM usuarios u
      JOIN alunos al ON al.id = u.aluno_id
      WHERE ${coluna} = ?
    `).all(valor);
  }

  if (destinatarios.length === 0) {
    return res.status(400).json({ erro: 'Nenhum usuário encontrado para esse público.' });
  }

  const resultado = banco.prepare(`
    INSERT INTO comunicados (autor_id, titulo, texto, tipo_publico, valor_publico, criado_em)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(req.usuario.id, titulo, texto, tipo, tipo === 'todos' ? null : valor, agora());

  for (const pessoa of destinatarios) {
    banco.prepare('INSERT INTO comunicados_destinatarios (comunicado_id, usuario_id) VALUES (?, ?)').run(Number(resultado.lastInsertRowid), pessoa.id);
    notificar(pessoa.id, 'Novo comunicado: ' + titulo);
  }

  avisarTodos();
  res.json({ ok: true, total: destinatarios.length });
});

app.get('/api/admin/comunicados', exigirLogin, exigirAdmin, (req, res) => {
  const lista = banco.prepare(`
    SELECT c.*, u.nome AS autor_nome,
      (SELECT COUNT(*) FROM comunicados_destinatarios cd WHERE cd.comunicado_id = c.id) AS total_destinatarios,
      (SELECT COUNT(*) FROM comunicados_destinatarios cd WHERE cd.comunicado_id = c.id AND cd.lido = 1) AS total_lidos,
      up.nome AS pessoa_nome
    FROM comunicados c
    JOIN usuarios u ON u.id = c.autor_id
    LEFT JOIN usuarios up ON c.tipo_publico = 'pessoa' AND up.id = CAST(c.valor_publico AS INTEGER)
    ORDER BY c.id DESC
  `).all();
  res.json(lista);
});

app.get('/api/admin/alunos', exigirLogin, exigirAdmin, (req, res) => {
  const alunos = banco.prepare(`
    SELECT al.*, u.nome_usuario AS conta_usuario
    FROM alunos al
    LEFT JOIN usuarios u ON u.aluno_id = al.id
    ORDER BY al.curso, al.classe, al.sala, al.periodo, al.primeiro_nome
  `).all();
  res.json(alunos);
});

app.post('/api/admin/alunos', exigirLogin, exigirAdmin, (req, res) => {
  const campos = ['primeiro_nome', 'ultimo_nome', 'curso', 'classe', 'sala', 'periodo'];
  for (const campo of campos) {
    if (!req.body[campo] || String(req.body[campo]).trim() === '') {
      return res.status(400).json({ erro: 'Preencha todos os dados do aluno.' });
    }
  }
  banco.prepare(`
    INSERT INTO alunos (primeiro_nome, ultimo_nome, curso, classe, sala, periodo, criado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(req.body.primeiro_nome).trim(),
    String(req.body.ultimo_nome).trim(),
    String(req.body.curso).trim(),
    String(req.body.classe).trim(),
    String(req.body.sala).trim(),
    String(req.body.periodo).trim(),
    agora()
  );
  res.json({ ok: true });
});

app.get('/api/admin/denuncias', exigirLogin, exigirAdmin, (req, res) => {
  const denuncias = banco.prepare(`
    SELECT d.id, d.motivo, d.status, d.criado_em,
      p.id AS post_id, p.texto AS post_texto,
      ua.nome AS autor_post, ud.nome AS denunciante
    FROM denuncias d
    LEFT JOIN posts p ON p.id = d.post_id
    LEFT JOIN usuarios ua ON ua.id = p.usuario_id
    LEFT JOIN usuarios ud ON ud.id = d.denunciante_id
    ORDER BY d.id DESC
  `).all();
  res.json(denuncias);
});

app.post('/api/admin/denuncias/:id/resolver', exigirLogin, exigirAdmin, (req, res) => {
  const denuncia = banco.prepare('SELECT * FROM denuncias WHERE id = ?').get(req.params.id);
  if (!denuncia) return res.status(404).json({ erro: 'Denúncia não encontrada.' });

  if (req.body.acao === 'apagar_post') {
    banco.prepare('DELETE FROM curtidas WHERE post_id = ?').run(denuncia.post_id);
    banco.prepare('DELETE FROM comentarios WHERE post_id = ?').run(denuncia.post_id);
    banco.prepare('DELETE FROM posts WHERE id = ?').run(denuncia.post_id);
    banco.prepare("UPDATE denuncias SET status = 'resolvida' WHERE post_id = ?").run(denuncia.post_id);
  } else {
    banco.prepare("UPDATE denuncias SET status = 'ignorada' WHERE id = ?").run(denuncia.id);
  }

  avisarTodos();
  res.json({ ok: true });
});

app.get('/api/admin/resumo', exigirLogin, exigirAdmin, (req, res) => {
  res.json({
    total_alunos: banco.prepare('SELECT COUNT(*) AS total FROM alunos WHERE ativo = 1').get().total,
    total_contas: banco.prepare("SELECT COUNT(*) AS total FROM usuarios WHERE papel = 'aluno'").get().total,
    total_posts: banco.prepare('SELECT COUNT(*) AS total FROM posts').get().total,
    total_comunicados: banco.prepare('SELECT COUNT(*) AS total FROM comunicados').get().total,
    denuncias_abertas: banco.prepare("SELECT COUNT(*) AS total FROM denuncias WHERE status = 'aberta'").get().total
  });
});

const servidor = http.createServer(app);
const io = new Server(servidor);

servidor.listen(PORTA, () => {
  console.log('Rede social rodando em http://localhost:' + PORTA);
});
