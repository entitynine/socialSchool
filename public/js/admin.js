let eu = null;
let opcoes = { cursos: [], classes: [], salas: [], periodos: [] };
let pessoas = [];
let timerAtualizar = null;

async function iniciar() {

  try {
    eu = await api('/eu');
  } catch (erro) {
    window.location.href = '/';
    return;
  }
  if (eu.papel !== 'admin') {
    window.location.href = '/rede.html';
    return;
  }

  document.getElementById('nomeTopo').textContent = eu.nome;
  document.getElementById('avatarTopo').textContent = iniciais(eu.nome);

  document.getElementById('tipoPublico').addEventListener('change', atualizarCampoValor);
  document.getElementById('formComunicado').addEventListener('submit', enviarComunicado);
  document.getElementById('formAluno').addEventListener('submit', adicionarAluno);
  document.getElementById('btnSair').addEventListener('click', async () => {
    await api('/sair', { method: 'POST' });
    window.location.href = '/';
  });

  await carregarTudo();
  conectarSocket(() => {
    clearTimeout(timerAtualizar);
    timerAtualizar = setTimeout(carregarTudo, 300);
  });
}

async function carregarTudo() {
  try {
    const resultados = await Promise.all([
      api('/admin/resumo'),
      api('/admin/comunicados'),
      api('/admin/denuncias'),
      api('/admin/alunos'),
      api('/base/opcoes'),
      api('/pessoas')
    ]);

    const resumo = resultados[0];
    const comunicados = resultados[1];
    const denuncias = resultados[2];
    const alunos = resultados[3];
    opcoes = resultados[4];
    pessoas = resultados[5];

    document.getElementById('numAlunos').textContent = resumo.total_alunos;
    document.getElementById('numContas').textContent = resumo.total_contas;
    document.getElementById('numPosts').textContent = resumo.total_posts;
    document.getElementById('numComunicados').textContent = resumo.total_comunicados;
    document.getElementById('numDenuncias').textContent = resumo.denuncias_abertas;

    desenharComunicadosAdmin(comunicados);
    desenharDenuncias(denuncias);
    desenharAlunos(alunos);
    atualizarCampoValor();
  } catch (erro) {
    if (erro.status === 401 || erro.status === 403) {
      window.location.href = '/';
      return;
    }
    console.error('Erro ao carregar o painel:', erro);
  }
}

function atualizarCampoValor() {
  const tipo = document.getElementById('tipoPublico').value;
  const campo = document.getElementById('campoValor');
  const select = document.getElementById('valorPublico');
  const label = document.getElementById('labelValor');

  if (tipo === 'todos') {
    campo.style.display = 'none';
    return;
  }
  campo.style.display = 'block';

  let lista = [];
  if (tipo === 'pessoa') {
    label.textContent = 'Pessoa';
    lista = pessoas.map((p) => ({ valor: String(p.id), texto: p.nome + ' (@' + p.nome_usuario + ')' }));
  } else {
    const rotulos = { curso: 'Curso', classe: 'Classe (ano)', sala: 'Sala', periodo: 'Período' };
    const chaves = { curso: 'cursos', classe: 'classes', sala: 'salas', periodo: 'periodos' };
    label.textContent = rotulos[tipo];
    lista = opcoes[chaves[tipo]].map((v) => ({ valor: v, texto: v }));
  }

  select.innerHTML = '';
  const vazio = document.createElement('option');
  vazio.value = '';
  vazio.textContent = 'Selecione...';
  select.appendChild(vazio);

  for (const item of lista) {
    const opcao = document.createElement('option');
    opcao.value = item.valor;
    opcao.textContent = item.texto;
    select.appendChild(opcao);
  }
}

async function enviarComunicado(evento) {
  evento.preventDefault();
  const erro = document.getElementById('erroComunicado');
  erro.className = 'mensagem-erro';
  erro.textContent = '';

  const tipo = document.getElementById('tipoPublico').value;
  const valor = tipo === 'todos' ? null : document.getElementById('valorPublico').value;

  try {
    const resposta = await api('/admin/comunicados', {
      method: 'POST',
      body: {
        titulo: document.getElementById('tituloComunicado').value,
        texto: document.getElementById('textoComunicado').value,
        tipo_publico: tipo,
        valor_publico: valor
      }
    });

    mostrarToast(resposta.total === 1 ? 'Comunicado enviado para 1 pessoa.' : 'Comunicado enviado para ' + resposta.total + ' pessoas.', 'ok');

    document.getElementById('formComunicado').reset();
    atualizarCampoValor();
    await carregarTudo();
  } catch (erroEnvio) {
    erro.textContent = erroEnvio.message;
    erro.className = 'mensagem-erro mostrar';
  }
}

function textoPublico(c) {
  if (c.tipo_publico === 'todos') return 'Toda a escola';
  if (c.tipo_publico === 'pessoa') return 'Pessoa: ' + (c.pessoa_nome || 'usuário removido');
  const nomes = { curso: 'Curso', classe: 'Classe', sala: 'Sala', periodo: 'Período' };
  return nomes[c.tipo_publico] + ': ' + c.valor_publico;
}

function desenharComunicadosAdmin(comunicados) {
  const container = document.getElementById('listaComunicadosAdmin');
  container.innerHTML = '';

  if (comunicados.length === 0) {
    container.appendChild(criar('div', 'vazio', 'Nenhum comunicado enviado ainda.'));
    return;
  }

  const tabela = document.createElement('table');
  const cabecalho = document.createElement('tr');
  ['Título', 'Público', 'Leituras'].forEach((titulo) => cabecalho.appendChild(criar('th', '', titulo)));
  tabela.appendChild(cabecalho);

  for (const c of comunicados) {
    const linha = document.createElement('tr');

    const celulaTitulo = document.createElement('td');
    celulaTitulo.appendChild(criar('b', '', c.titulo));
    celulaTitulo.appendChild(criar('div', 'meta', tempoAtras(c.criado_em) + ' · por ' + c.autor_nome));
    linha.appendChild(celulaTitulo);

    linha.appendChild(criar('td', '', textoPublico(c)));
    linha.appendChild(criar('td', '', c.total_lidos + ' de ' + c.total_destinatarios));

    tabela.appendChild(linha);
  }

  container.appendChild(tabela);
}

function desenharDenuncias(denuncias) {
  const container = document.getElementById('listaDenuncias');
  container.innerHTML = '';

  if (denuncias.length === 0) {
    container.appendChild(criar('div', 'vazio', 'Nenhuma denúncia. Tudo tranquilo!'));
    return;
  }

  for (const d of denuncias) {
    const item = document.createElement('div');
    item.style.borderBottom = '1px solid var(--borda)';
    item.style.padding = '10px 0';

    const topo = document.createElement('div');
    topo.style.display = 'flex';
    topo.style.justifyContent = 'space-between';
    topo.style.gap = '8px';
    topo.style.flexWrap = 'wrap';
    topo.appendChild(criar('b', '', 'Post de ' + (d.autor_post || '(usuário removido)')));
    topo.appendChild(criar('span', 'selo ' + (d.status === 'aberta' ? 'vermelho' : 'cinza'), d.status));
    item.appendChild(topo);

    item.appendChild(criar('div', 'meta', 'Denunciado por ' + d.denunciante + ' · ' + tempoAtras(d.criado_em)));
    item.appendChild(criar('p', '', d.post_texto ? '"' + d.post_texto + '"' : '(post já apagado)'));
    item.appendChild(criar('div', 'meta', 'Motivo: ' + d.motivo));

    if (d.status === 'aberta') {
      const acoes = criar('div', 'acoes-admin');
      acoes.style.marginTop = '8px';

      const btnApagar = criar('button', 'botao-vermelho botao-pequeno', 'Apagar post');
      btnApagar.addEventListener('click', async () => {
        if (!confirm('Apagar este post? Essa ação não pode ser desfeita.')) return;
        try {
          await api('/admin/denuncias/' + d.id + '/resolver', { method: 'POST', body: { acao: 'apagar_post' } });
          mostrarToast('Post apagado.', 'ok');
          await carregarTudo();
        } catch (erro) { mostrarToast(erro.message, 'erro'); }
      });
      acoes.appendChild(btnApagar);

      const btnIgnorar = criar('button', 'botao-claro botao-pequeno', 'Ignorar');
      btnIgnorar.addEventListener('click', async () => {
        try {
          await api('/admin/denuncias/' + d.id + '/resolver', { method: 'POST', body: { acao: 'ignorar' } });
          await carregarTudo();
        } catch (erro) { mostrarToast(erro.message, 'erro'); }
      });
      acoes.appendChild(btnIgnorar);

      item.appendChild(acoes);
    }

    container.appendChild(item);
  }
}

function desenharAlunos(alunos) {
  const corpo = document.getElementById('corpoAlunos');
  corpo.innerHTML = '';

  for (const aluno of alunos) {
    const linha = document.createElement('tr');

    const celulaNome = document.createElement('td');
    celulaNome.appendChild(criar('b', '', aluno.primeiro_nome + ' ' + aluno.ultimo_nome));
    linha.appendChild(celulaNome);

    linha.appendChild(criar('td', '', aluno.curso + ' · ' + aluno.classe + ' · Sala ' + aluno.sala + ' · ' + aluno.periodo));

    const celulaConta = document.createElement('td');
    if (aluno.conta_usuario) {
      celulaConta.appendChild(criar('span', 'selo verde', '@' + aluno.conta_usuario));
    } else {
      celulaConta.appendChild(criar('span', 'selo cinza', 'Sem conta'));
    }
    linha.appendChild(celulaConta);

    corpo.appendChild(linha);
  }
}

async function adicionarAluno(evento) {
  evento.preventDefault();
  const erro = document.getElementById('erroAluno');
  erro.className = 'mensagem-erro';
  erro.textContent = '';

  try {
    await api('/admin/alunos', {
      method: 'POST',
      body: {
        primeiro_nome: document.getElementById('alunoPrimeiro').value,
        ultimo_nome: document.getElementById('alunoUltimo').value,
        curso: document.getElementById('alunoCurso').value,
        classe: document.getElementById('alunoClasse').value,
        sala: document.getElementById('alunoSala').value,
        periodo: document.getElementById('alunoPeriodo').value
      }
    });
    mostrarToast('Aluno adicionado à base.', 'ok');
    document.getElementById('formAluno').reset();
    await carregarTudo();
  } catch (erroEnvio) {
    erro.textContent = erroEnvio.message;
    erro.className = 'mensagem-erro mostrar';
  }
}

iniciar();
