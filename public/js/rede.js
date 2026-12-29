let eu = null;
let pessoasCache = [];
let notificacoesCache = [];
let comunicadosCache = [];
let conversasCache = [];
let conversaAberta = null;
let rascunhoMensagem = '';
let postsAbertos = new Set();
let rascunhosComentario = {};
let timerAtualizar = null;

async function iniciar() {

  try {
    eu = await api('/eu');
  } catch (erro) {
    window.location.href = '/';
    return;
  }

  document.getElementById('nomeTopo').textContent = eu.nome;
  document.getElementById('usuarioTopo').textContent = '@' + eu.nome_usuario;
  document.getElementById('avatarTopo').textContent = iniciais(eu.nome);
  if (eu.papel === 'admin') {
    document.getElementById('linkAdmin').style.display = 'inline-block';
  }

  document.querySelectorAll('#menu button').forEach((botao) => {
    botao.addEventListener('click', () => mostrarSecao(botao.dataset.secao));
  });

  document.getElementById('formPost').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const campo = document.getElementById('textoPost');
    const texto = campo.value.trim();
    if (texto === '') return;
    try {
      await api('/posts', { method: 'POST', body: { texto: texto } });
      campo.value = '';
      await carregarTudo();
    } catch (erro) {
      mostrarToast(erro.message, 'erro');
    }
  });

  document.getElementById('btnLerNotificacoes').addEventListener('click', async () => {
    try {
      await api('/notificacoes/lidas', { method: 'POST' });
      await carregarTudo();
    } catch (erro) { mostrarToast(erro.message, 'erro'); }
  });

  document.getElementById('selectNovaConversa').addEventListener('change', (evento) => {
    if (evento.target.value) abrirConversa(evento.target.value);
  });

  document.getElementById('btnSair').addEventListener('click', async () => {
    await api('/sair', { method: 'POST' });
    window.location.href = '/';
  });

  await carregarTudo();
  conectarSocket(agendarAtualizacao);
}

function agendarAtualizacao() {
  clearTimeout(timerAtualizar);
  timerAtualizar = setTimeout(carregarTudo, 250);
}

async function carregarTudo() {
  try {

    const resultados = await Promise.all([
      api('/posts'),
      api('/pessoas'),
      api('/notificacoes'),
      api('/comunicados'),
      api('/mensagens'),
      api('/eu')
    ]);

    const posts = resultados[0];
    const pessoas = resultados[1];
    const notificacoes = resultados[2];
    const comunicados = resultados[3];
    const conversas = resultados[4];
    eu = resultados[5];

    pessoasCache = pessoas;
    notificacoesCache = notificacoes;
    comunicadosCache = comunicados;
    conversasCache = conversas;

    desenharPosts(posts);
    desenharPessoas(pessoas);
    desenharNotificacoes(notificacoes);
    desenharComunicados(comunicados);
    desenharConversas(conversas);
    preencherSelectPessoas(pessoas);
    desenharPerfil(posts);
    atualizarContadores();

    if (conversaAberta) {
      await carregarJanelaChat();
    }
  } catch (erro) {

    if (erro.status === 401) {
      window.location.href = '/';
      return;
    }
    console.error('Erro ao carregar dados:', erro);
  }
}

function mostrarSecao(nome) {

  document.querySelectorAll('#menu button').forEach((botao) => {
    botao.classList.toggle('ativo', botao.dataset.secao === nome);
  });

  document.querySelectorAll('.secao').forEach((secao) => {
    secao.classList.toggle('ativa', secao.id === 'secao-' + nome);
  });
}

function colocarContador(id, numero) {
  const elemento = document.getElementById(id);
  elemento.textContent = numero;
  elemento.classList.toggle('zero', numero === 0);
}

function atualizarContadores() {
  const notificacoesNaoLidas = notificacoesCache.filter((n) => n.lida === 0).length;
  const comunicadosNaoLidos = comunicadosCache.filter((c) => c.lido === 0).length;

  const mensagensNaoLidas = conversasCache.reduce((soma, c) => soma + c.nao_lidas, 0);

  const pedidosPendentes = pessoasCache.filter((p) => p.amizade_status === 'pendente_recebida').length;

  colocarContador('contadorNotificacoes', notificacoesNaoLidas);
  colocarContador('contadorComunicados', comunicadosNaoLidos);
  colocarContador('contadorMensagens', mensagensNaoLidas);
  colocarContador('contadorPedidos', pedidosPendentes);
}

function desenharPosts(posts) {
  const lista = document.getElementById('listaPosts');

  for (const id of postsAbertos) {
    const campo = document.getElementById('comentario-input-' + id);
    if (campo) rascunhosComentario[id] = campo.value;
  }

  lista.innerHTML = '';
  if (posts.length === 0) {
    lista.appendChild(criar('div', 'cartao vazio', 'Nenhum post ainda. Seja o primeiro a publicar!'));
    return;
  }

  for (const post of posts) {
    lista.appendChild(criarCartaoPost(post));
  }

  for (const id of postsAbertos) {
    const caixa = document.getElementById('comentarios-' + id);
    if (caixa) {
      caixa.classList.add('aberto');
      carregarComentarios(id);
    }
  }
}

function criarCartaoPost(post) {
  const article = criar('article', 'cartao post');

  const cabecalho = criar('div', 'post-cabecalho');
  cabecalho.appendChild(criarAvatar(post.autor_nome, post.autor_id === eu.id ? 'vermelho' : ''));

  const dados = criar('div', 'dados');
  dados.appendChild(criar('b', '', post.autor_nome));
  dados.appendChild(criar('div', 'usuario', '@' + post.autor_usuario + ' · ' + tempoAtras(post.criado_em)));
  if (post.curso) {
    dados.appendChild(criar('div', 'info', post.curso + ' · ' + post.classe + ' · Sala ' + post.sala + ' · ' + post.periodo));
  }
  cabecalho.appendChild(dados);
  article.appendChild(cabecalho);

  article.appendChild(criar('p', 'post-texto', post.texto));

  const acoes = criar('div', 'post-acoes');

  const btnCurtir = criar('button', post.curti_eu ? 'curtido' : '', '♥ Curtir (' + post.total_curtidas + ')');
  btnCurtir.addEventListener('click', async () => {
    try {
      await api('/posts/' + post.id + '/curtir', { method: 'POST' });
      await carregarTudo();
    } catch (erro) { mostrarToast(erro.message, 'erro'); }
  });
  acoes.appendChild(btnCurtir);

  const btnComentar = criar('button', '', 'Comentar (' + post.total_comentarios + ')');
  btnComentar.addEventListener('click', () => {
    const caixa = document.getElementById('comentarios-' + post.id);
    if (caixa.classList.contains('aberto')) {
      caixa.classList.remove('aberto');
      postsAbertos.delete(post.id);
    } else {
      caixa.classList.add('aberto');
      postsAbertos.add(post.id);
      carregarComentarios(post.id);
    }
  });
  acoes.appendChild(btnComentar);

  const btnDenunciar = criar('button', '', 'Denunciar');
  btnDenunciar.addEventListener('click', async () => {
    const motivo = prompt('Por que você está denunciando este post?');
    if (!motivo || motivo.trim() === '') return;
    try {
      await api('/posts/' + post.id + '/denunciar', { method: 'POST', body: { motivo: motivo } });
      mostrarToast('Denúncia enviada para a administração.', 'ok');
    } catch (erro) { mostrarToast(erro.message, 'erro'); }
  });
  acoes.appendChild(btnDenunciar);

  if (post.autor_id === eu.id || eu.papel === 'admin') {
    const btnApagar = criar('button', 'apagar', 'Apagar');
    btnApagar.addEventListener('click', async () => {
      if (!confirm('Apagar este post?')) return;
      try {
        await api('/posts/' + post.id, { method: 'DELETE' });
        postsAbertos.delete(post.id);
        await carregarTudo();
      } catch (erro) { mostrarToast(erro.message, 'erro'); }
    });
    acoes.appendChild(btnApagar);
  }
  article.appendChild(acoes);

  const caixa = criar('div', 'comentarios');
  caixa.id = 'comentarios-' + post.id;

  const lista = criar('div', '');
  lista.id = 'comentarios-lista-' + post.id;
  caixa.appendChild(lista);

  const form = criar('form', 'form-comentario');
  const input = document.createElement('input');
  input.id = 'comentario-input-' + post.id;
  input.placeholder = 'Escreva um comentário...';
  input.maxLength = 500;
  input.addEventListener('input', () => { rascunhosComentario[post.id] = input.value; });

  const botao = criar('button', 'botao-pequeno', 'Enviar');
  botao.type = 'submit';

  form.appendChild(input);
  form.appendChild(botao);
  form.addEventListener('submit', (evento) => enviarComentario(evento, post.id));
  caixa.appendChild(form);

  article.appendChild(caixa);
  return article;
}

async function carregarComentarios(postId) {
  const lista = document.getElementById('comentarios-lista-' + postId);
  if (!lista) return;

  try {
    const comentarios = await api('/posts/' + postId + '/comentarios');
    lista.innerHTML = '';

    if (comentarios.length === 0) {
      lista.appendChild(criar('div', 'vazio', 'Nenhum comentário ainda.'));
    }

    for (const c of comentarios) {
      const item = criar('div', 'comentario');
      item.appendChild(criarAvatar(c.autor_nome, 'pequeno'));

      const balao = criar('div', 'balao');
      balao.appendChild(criar('b', '', c.autor_nome + ' '));
      balao.appendChild(criar('small', '', '· ' + tempoAtras(c.criado_em)));
      balao.appendChild(document.createElement('br'));
      balao.appendChild(document.createTextNode(c.texto));
      item.appendChild(balao);

      lista.appendChild(item);
    }

    const campo = document.getElementById('comentario-input-' + postId);
    if (campo && rascunhosComentario[postId]) {
      campo.value = rascunhosComentario[postId];
    }
  } catch (erro) {
    console.error(erro);
  }
}

async function enviarComentario(evento, postId) {
  evento.preventDefault();
  const input = document.getElementById('comentario-input-' + postId);
  const texto = input.value.trim();
  if (texto === '') return;

  try {
    await api('/posts/' + postId + '/comentarios', { method: 'POST', body: { texto: texto } });
    input.value = '';
    delete rascunhosComentario[postId];
    await carregarTudo();
  } catch (erro) {
    mostrarToast(erro.message, 'erro');
  }
}

function desenharPessoas(pessoas) {
  const container = document.getElementById('listaPessoas');
  container.innerHTML = '';

  if (pessoas.length === 0) {
    container.appendChild(criar('div', 'vazio', 'Nenhum colega cadastrado ainda.'));
    return;
  }

  for (const pessoa of pessoas) {
    const item = criar('div', 'pessoa');
    item.appendChild(criarAvatar(pessoa.nome));

    const dados = criar('div', 'dados');
    dados.appendChild(criar('b', '', pessoa.nome));
    let linha = '@' + pessoa.nome_usuario;
    if (pessoa.curso) linha += ' · ' + pessoa.curso + ' · ' + pessoa.classe + ' · Sala ' + pessoa.sala + ' · ' + pessoa.periodo;
    dados.appendChild(criar('small', '', linha));

    const selos = criar('div', '');
    if (pessoa.mesma_turma) selos.appendChild(criar('span', 'chip', 'Mesma turma'));
    if (pessoa.amizade_status === 'amigos') selos.appendChild(criar('span', 'chip verde', 'Amigos'));
    if (pessoa.amizade_status === 'pendente_enviada') selos.appendChild(criar('span', 'chip amarelo', 'Pedido enviado'));
    if (pessoa.amizade_status === 'pendente_recebida') selos.appendChild(criar('span', 'chip vermelho', 'Quer ser seu amigo'));
    if (selos.childNodes.length > 0) dados.appendChild(selos);
    item.appendChild(dados);

    const acoes = criar('div', 'acoes');

    const btnSeguir = criar(
      'button',
      pessoa.sigo_eu ? 'botao-claro botao-pequeno' : 'botao-pequeno',
      (pessoa.sigo_eu ? 'Seguindo' : 'Seguir') + ' · ' + pessoa.total_seguidores
    );
    btnSeguir.addEventListener('click', async () => {
      try {
        await api('/pessoas/' + pessoa.id + '/seguir', { method: 'POST' });
        await carregarTudo();
      } catch (erro) { mostrarToast(erro.message, 'erro'); }
    });
    acoes.appendChild(btnSeguir);

    if (pessoa.amizade_status === 'nenhuma') {
      const btnPedir = criar('button', 'botao-pequeno', 'Adicionar amigo');
      btnPedir.addEventListener('click', async () => {
        try {
          await api('/pessoas/' + pessoa.id + '/amizade', { method: 'POST' });
          await carregarTudo();
        } catch (erro) { mostrarToast(erro.message, 'erro'); }
      });
      acoes.appendChild(btnPedir);

    } else if (pessoa.amizade_status === 'pendente_enviada') {
      const btnEsperando = criar('button', 'botao-claro botao-pequeno', 'Pedido enviado');
      btnEsperando.disabled = true;
      acoes.appendChild(btnEsperando);

    } else if (pessoa.amizade_status === 'pendente_recebida') {

      const btnAceitar = criar('button', 'botao-pequeno', 'Aceitar');
      btnAceitar.addEventListener('click', async () => {
        try {
          await api('/amizades/' + pessoa.amizade_id + '/aceitar', { method: 'POST' });
          mostrarToast('Amizade aceita! Agora vocês podem trocar mensagens.', 'ok');
          await carregarTudo();
        } catch (erro) { mostrarToast(erro.message, 'erro'); }
      });
      acoes.appendChild(btnAceitar);

      const btnRecusar = criar('button', 'botao-claro botao-pequeno', 'Recusar');
      btnRecusar.addEventListener('click', async () => {
        try {
          await api('/amizades/' + pessoa.amizade_id + '/recusar', { method: 'POST' });
          await carregarTudo();
        } catch (erro) { mostrarToast(erro.message, 'erro'); }
      });
      acoes.appendChild(btnRecusar);

    } else if (pessoa.amizade_status === 'amigos') {
      const btnAmigos = criar('button', 'botao-claro botao-pequeno', 'Amigos ✓');
      btnAmigos.disabled = true;
      acoes.appendChild(btnAmigos);
    }

    const btnMensagem = criar('button', 'botao-claro botao-pequeno', 'Mensagem');
    if (pessoa.pode_mensagem) {
      btnMensagem.addEventListener('click', () => abrirConversa(pessoa.id));
    } else {
      btnMensagem.disabled = true;
      btnMensagem.title = 'Só é possível mandar mensagem para a mesma turma ou para amigos. Envie um pedido de amizade.';
    }
    acoes.appendChild(btnMensagem);

    item.appendChild(acoes);
    container.appendChild(item);
  }
}

function desenharComunicados(comunicados) {
  const container = document.getElementById('listaComunicados');
  container.innerHTML = '';

  if (comunicados.length === 0) {
    container.appendChild(criar('div', 'vazio', 'Nenhum comunicado por enquanto.'));
    return;
  }

  for (const c of comunicados) {
    const article = criar('article', 'cartao comunicado' + (c.lido === 0 ? ' nao-lido' : ''));

    const cabecalho = criar('div', 'cabecalho');
    const bloco = criar('div', '');
    bloco.appendChild(criar('h3', '', c.titulo));
    bloco.appendChild(criar('div', 'meta', 'Por ' + c.autor_nome + ' · ' + tempoAtras(c.criado_em)));
    cabecalho.appendChild(bloco);

    if (c.lido === 0) {
      cabecalho.appendChild(criar('span', 'etiqueta-novo', 'NOVO'));
    }
    article.appendChild(cabecalho);
    article.appendChild(criar('p', 'texto', c.texto));

    if (c.lido === 0) {
      const botao = criar('button', 'botao-claro botao-pequeno', 'Marcar como lido');
      botao.style.marginTop = '12px';
      botao.addEventListener('click', async () => {
        try {
          await api('/comunicados/' + c.id + '/lido', { method: 'POST' });
          await carregarTudo();
        } catch (erro) { mostrarToast(erro.message, 'erro'); }
      });
      article.appendChild(botao);
    }

    container.appendChild(article);
  }
}

function desenharNotificacoes(notificacoes) {
  const container = document.getElementById('listaNotificacoes');
  container.innerHTML = '';

  if (notificacoes.length === 0) {
    container.appendChild(criar('div', 'vazio', 'Nada por aqui ainda.'));
    return;
  }

  for (const n of notificacoes) {
    const item = criar('div', 'notificacao' + (n.lida === 1 ? ' lida' : ''));
    item.appendChild(criar('div', 'bolinha'));

    const texto = criar('div', 'texto');
    texto.appendChild(criar('span', '', n.texto));
    texto.appendChild(criar('span', 'quando', tempoAtras(n.criado_em)));
    item.appendChild(texto);

    container.appendChild(item);
  }
}

function desenharConversas(conversas) {
  const lista = document.getElementById('listaConversas');
  lista.innerHTML = '';

  if (conversas.length === 0) {
    lista.appendChild(criar('div', 'vazio', 'Nenhuma conversa ainda.'));
    return;
  }

  for (const c of conversas) {
    const item = criar('div', 'chat-conversa' + (c.usuario_id === conversaAberta ? ' ativa' : ''));
    item.appendChild(criarAvatar(c.nome, 'pequeno'));

    const dados = criar('div', 'dados');
    dados.appendChild(criar('b', '', c.nome));
    const previa = c.ultima_mensagem.length > 28 ? c.ultima_mensagem.slice(0, 28) + '…' : c.ultima_mensagem;
    dados.appendChild(criar('small', '', previa));
    item.appendChild(dados);

    if (c.nao_lidas > 0) {
      item.appendChild(criar('span', 'contador', String(c.nao_lidas)));
    }

    item.addEventListener('click', () => abrirConversa(c.usuario_id));
    lista.appendChild(item);
  }
}

function preencherSelectPessoas(pessoas) {
  const select = document.getElementById('selectNovaConversa');
  select.innerHTML = '';
  const vazio = document.createElement('option');
  vazio.value = '';
  vazio.textContent = 'Escolha uma pessoa';
  select.appendChild(vazio);

  for (const pessoa of pessoas) {
    if (!pessoa.pode_mensagem) continue;
    const opcao = document.createElement('option');
    opcao.value = pessoa.id;
    opcao.textContent = pessoa.nome + ' (@' + pessoa.nome_usuario + ')';
    select.appendChild(opcao);
  }
  if (conversaAberta) select.value = String(conversaAberta);
}

async function abrirConversa(id) {
  conversaAberta = Number(id);
  rascunhoMensagem = '';
  mostrarSecao('mensagens');
  const select = document.getElementById('selectNovaConversa');
  select.value = String(conversaAberta);

  try {
    await carregarJanelaChat();
    const conversas = await api('/mensagens');
    conversasCache = conversas;
    desenharConversas(conversas);
    atualizarContadores();
  } catch (erro) {

    conversaAberta = null;
    select.value = '';
    desenharConversas(conversasCache);
    const janela = document.getElementById('janelaChat');
    janela.innerHTML = '';
    janela.appendChild(criar('div', 'vazio', 'Escolha uma conversa ao lado ou comece uma nova.'));
    mostrarToast(erro.message, 'erro');
  }
}

async function carregarJanelaChat() {
  if (!conversaAberta) return;
  const dados = await api('/mensagens/' + conversaAberta);
  const janela = document.getElementById('janelaChat');

  const inputAntigo = document.getElementById('inputMensagem');
  if (inputAntigo) rascunhoMensagem = inputAntigo.value;

  janela.innerHTML = '';

  const topo = criar('div', 'chat-topo');
  topo.appendChild(criarAvatar(dados.outro.nome, 'pequeno vermelho'));
  topo.appendChild(criar('span', '', dados.outro.nome + '  @' + dados.outro.nome_usuario));
  janela.appendChild(topo);

  const area = criar('div', 'chat-mensagens');
  if (dados.mensagens.length === 0) {
    area.appendChild(criar('div', 'vazio', 'Nenhuma mensagem ainda. Diga oi!'));
  }
  for (const m of dados.mensagens) {
    const souEu = m.de_id === eu.id;
    const bolha = criar('div', 'bolha ' + (souEu ? 'eu' : 'outro'));
    bolha.appendChild(document.createTextNode(m.texto));
    bolha.appendChild(criar('small', '', tempoAtras(m.criado_em)));
    area.appendChild(bolha);
  }
  janela.appendChild(area);

  const form = criar('form', 'form-mensagem');
  const input = document.createElement('input');
  input.id = 'inputMensagem';
  input.placeholder = 'Escreva sua mensagem...';
  input.autocomplete = 'off';
  input.value = rascunhoMensagem;
  const botao = criar('button', '', 'Enviar');
  botao.type = 'submit';
  form.appendChild(input);
  form.appendChild(botao);
  form.addEventListener('submit', (evento) => enviarMensagem(evento, conversaAberta));
  janela.appendChild(form);

  area.scrollTop = area.scrollHeight;
}

async function enviarMensagem(evento, usuarioId) {
  evento.preventDefault();
  const input = document.getElementById('inputMensagem');
  const texto = input.value.trim();
  if (texto === '') return;

  try {
    await api('/mensagens/' + usuarioId, { method: 'POST', body: { texto: texto } });
    rascunhoMensagem = '';
    input.value = '';
    await carregarTudo();
  } catch (erro) {
    mostrarToast(erro.message, 'erro');
  }
}

function desenharPerfil(posts) {
  const cartao = document.getElementById('cartaoPerfil');
  cartao.innerHTML = '';

  const meusPosts = posts.filter((p) => p.autor_id === eu.id).length;

  const topo = criar('div', 'perfil-topo');
  topo.appendChild(criarAvatar(eu.nome, 'grande vermelho'));
  const blocoNome = criar('div', '');
  blocoNome.appendChild(criar('h2', '', eu.nome));
  blocoNome.appendChild(criar('div', 'usuario', '@' + eu.nome_usuario + (eu.papel === 'admin' ? ' · Administração' : '')));
  topo.appendChild(blocoNome);
  cartao.appendChild(topo);

  if (eu.bio) {
    cartao.appendChild(criar('p', '', eu.bio));
  }

  const info = criar('div', 'perfil-info');
  if (eu.aluno) {
    const linha = criar('div', '');
    linha.appendChild(criar('span', 'chip', eu.aluno.curso));
    linha.appendChild(criar('span', 'chip', eu.aluno.classe));
    linha.appendChild(criar('span', 'chip', 'Sala ' + eu.aluno.sala));
    linha.appendChild(criar('span', 'chip', eu.aluno.periodo));
    info.appendChild(linha);
  }
  info.appendChild(criar('div', '', 'Posts: ' + meusPosts + ' · Seguidores: ' + eu.total_seguidores + ' · Seguindo: ' + eu.total_seguindo));
  cartao.appendChild(info);
}

iniciar();
