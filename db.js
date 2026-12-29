const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const path = require('node:path');

const banco = new DatabaseSync(path.join(__dirname, 'banco.db'));

banco.exec(`
  CREATE TABLE IF NOT EXISTS alunos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    primeiro_nome TEXT NOT NULL,
    ultimo_nome TEXT NOT NULL,
    curso TEXT NOT NULL,
    classe TEXT NOT NULL,
    sala TEXT NOT NULL,
    periodo TEXT NOT NULL,
    ativo INTEGER NOT NULL DEFAULT 1,
    reivindicado INTEGER NOT NULL DEFAULT 0,
    criado_em TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    aluno_id INTEGER,
    nome TEXT NOT NULL,
    nome_usuario TEXT NOT NULL UNIQUE,
    senha_hash TEXT NOT NULL,
    papel TEXT NOT NULL DEFAULT 'aluno',
    bio TEXT NOT NULL DEFAULT '',
    criado_em TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER NOT NULL,
    texto TEXT NOT NULL,
    criado_em TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS curtidas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    usuario_id INTEGER NOT NULL,
    UNIQUE(post_id, usuario_id)
  );

  CREATE TABLE IF NOT EXISTS comentarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    usuario_id INTEGER NOT NULL,
    texto TEXT NOT NULL,
    criado_em TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS seguidores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seguidor_id INTEGER NOT NULL,
    seguido_id INTEGER NOT NULL,
    UNIQUE(seguidor_id, seguido_id)
  );

  CREATE TABLE IF NOT EXISTS amizades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    solicitante_id INTEGER NOT NULL,
    destinatario_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pendente',
    criado_em TEXT NOT NULL,
    respondido_em TEXT
  );

  CREATE TABLE IF NOT EXISTS notificacoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER NOT NULL,
    texto TEXT NOT NULL,
    lida INTEGER NOT NULL DEFAULT 0,
    criado_em TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS comunicados (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    autor_id INTEGER NOT NULL,
    titulo TEXT NOT NULL,
    texto TEXT NOT NULL,
    tipo_publico TEXT NOT NULL,
    valor_publico TEXT,
    criado_em TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS comunicados_destinatarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    comunicado_id INTEGER NOT NULL,
    usuario_id INTEGER NOT NULL,
    lido INTEGER NOT NULL DEFAULT 0,
    UNIQUE(comunicado_id, usuario_id)
  );

  CREATE TABLE IF NOT EXISTS mensagens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    de_id INTEGER NOT NULL,
    para_id INTEGER NOT NULL,
    texto TEXT NOT NULL,
    lida INTEGER NOT NULL DEFAULT 0,
    criado_em TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS denuncias (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    denunciante_id INTEGER NOT NULL,
    post_id INTEGER NOT NULL,
    motivo TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'aberta',
    criado_em TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessoes (
    token TEXT PRIMARY KEY,
    usuario_id INTEGER NOT NULL,
    criado_em TEXT NOT NULL
  );
`);

function hashSenha(senha) {
  return crypto.createHash('sha256').update(senha).digest('hex');
}

function normalizar(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function agora() {
  return new Date().toISOString();
}

function popularBanco() {
  const total = banco.prepare('SELECT COUNT(*) AS total FROM alunos').get().total;
  if (total > 0) {
    return;
  }

  console.log('Banco vazio: inserindo dados de teste...');

  const alunosDeTeste = [
    ['Ana Beatriz', 'Souza', 'Informática', '1º Ano', 'A', 'Manhã'],
    ['Bruno', 'Carvalho', 'Informática', '1º Ano', 'A', 'Manhã'],
    ['Carla', 'Mendes', 'Informática', '2º Ano', 'A', 'Manhã'],
    ['Diego', 'Almeida', 'Informática', '3º Ano', 'B', 'Tarde'],
    ['Elisa', 'Rocha', 'Enfermagem', '1º Ano', 'A', 'Manhã'],
    ['Felipe', 'Nunes', 'Enfermagem', '1º Ano', 'B', 'Tarde'],
    ['Gabriela', 'Pires', 'Enfermagem', '2º Ano', 'A', 'Manhã'],
    ['Henrique', 'Lopes', 'Enfermagem', '3º Ano', 'A', 'Manhã'],
    ['Isabela', 'Fontes', 'Contabilidade', '1º Ano', 'A', 'Noite'],
    ['João Vitor', 'Ramos', 'Contabilidade', '1º Ano', 'B', 'Noite'],
    ['Karina', 'Duarte', 'Contabilidade', '2º Ano', 'A', 'Noite'],
    ['Lucas', 'Teixeira', 'Contabilidade', '3º Ano', 'A', 'Noite'],
    ['Mariana', 'Costa', 'Administração', '1º Ano', 'A', 'Tarde'],
    ['Nicolas', 'Barros', 'Administração', '1º Ano', 'B', 'Tarde'],
    ['Olívia', 'Freitas', 'Administração', '2º Ano', 'A', 'Tarde'],
    ['Pedro', 'Martins', 'Administração', '3º Ano', 'A', 'Tarde'],
    ['Rafaela', 'Gomes', 'Informática', '1º Ano', 'C', 'Tarde'],
    ['Samuel', 'Dias', 'Informática', '2º Ano', 'B', 'Manhã'],
    ['Tatiane', 'Moura', 'Enfermagem', '2º Ano', 'B', 'Tarde'],
    ['Vitor', 'Campos', 'Administração', '1º Ano', 'C', 'Noite']
  ];

  const inserirAluno = banco.prepare(`
    INSERT INTO alunos (primeiro_nome, ultimo_nome, curso, classe, sala, periodo, criado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const aluno of alunosDeTeste) {
    inserirAluno.run(aluno[0], aluno[1], aluno[2], aluno[3], aluno[4], aluno[5], agora());
  }

  banco.prepare(`
    INSERT INTO usuarios (aluno_id, nome, nome_usuario, senha_hash, papel, bio, criado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(null, 'Coordenação ALPEGA', 'admin', hashSenha('admin123'), 'admin', 'Conta administrativa da escola.', agora());

  banco.prepare(`
    INSERT INTO usuarios (aluno_id, nome, nome_usuario, senha_hash, papel, bio, criado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(1, 'Ana Beatriz Souza', 'ana.souza', hashSenha('123456'), 'aluno', 'Estudante de Informática.', agora());
  banco.prepare('UPDATE alunos SET reivindicado = 1 WHERE id = 1').run();

  banco.prepare(`
    INSERT INTO usuarios (aluno_id, nome, nome_usuario, senha_hash, papel, bio, criado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(2, 'Bruno Carvalho', 'bruno.carvalho', hashSenha('123456'), 'aluno', 'Estudante de Informática.', agora());
  banco.prepare('UPDATE alunos SET reivindicado = 1 WHERE id = 2').run();

  const post1 = banco.prepare('INSERT INTO posts (usuario_id, texto, criado_em) VALUES (?, ?, ?)')
    .run(2, 'Bem-vindos à rede social da escola! Alguém mais animado para a semana de provas?', agora());
  const post2 = banco.prepare('INSERT INTO posts (usuario_id, texto, criado_em) VALUES (?, ?, ?)')
    .run(3, 'Dica de estudo: fazer resumos com as próprias palavras ajuda muito a fixar a matéria.', agora());

  banco.prepare('INSERT INTO curtidas (post_id, usuario_id) VALUES (?, ?)').run(post1.lastInsertRowid, 3);
  banco.prepare('INSERT INTO comentarios (post_id, usuario_id, texto, criado_em) VALUES (?, ?, ?, ?)')
    .run(post1.lastInsertRowid, 3, 'Eu! Vamos criar um grupo de estudos da turma.', agora());

  banco.prepare('INSERT INTO seguidores (seguidor_id, seguido_id) VALUES (?, ?)').run(2, 3);
  banco.prepare('INSERT INTO seguidores (seguidor_id, seguido_id) VALUES (?, ?)').run(3, 2);

  const comunicado = banco.prepare(`
    INSERT INTO comunicados (autor_id, titulo, texto, tipo_publico, valor_publico, criado_em)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(1, 'Bem-vindos à nossa rede!', 'Este é o canal oficial de comunicados da escola. Fiquem atentos às novidades.', 'todos', null, agora());

  const usuarios = banco.prepare('SELECT id FROM usuarios').all();
  for (const u of usuarios) {
    banco.prepare('INSERT INTO comunicados_destinatarios (comunicado_id, usuario_id) VALUES (?, ?)')
      .run(comunicado.lastInsertRowid, u.id);
  }

  console.log('Dados de teste inseridos.');
}

popularBanco();

module.exports = { banco, hashSenha, normalizar, agora };
