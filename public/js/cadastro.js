const formCadastro = document.getElementById('formCadastro');
const erroCadastro = document.getElementById('erroCadastro');

function preencherSelect(idSelect, opcoes) {
  const select = document.getElementById(idSelect);
  select.innerHTML = '';

  const vazio = document.createElement('option');
  vazio.value = '';
  vazio.textContent = 'Selecione...';
  select.appendChild(vazio);

  for (const opcao of opcoes) {
    const item = document.createElement('option');
    item.value = opcao;
    item.textContent = opcao;
    select.appendChild(item);
  }
}

async function carregarOpcoes() {
  try {
    const opcoes = await api('/base/opcoes');
    preencherSelect('curso', opcoes.cursos);
    preencherSelect('classe', opcoes.classes);
    preencherSelect('sala', opcoes.salas);
    preencherSelect('periodo', opcoes.periodos);
  } catch (erro) {
    erroCadastro.textContent = 'Não foi possível carregar as opções: ' + erro.message;
    erroCadastro.className = 'mensagem-erro mostrar';
  }
}

carregarOpcoes();

formCadastro.addEventListener('submit', async (evento) => {
  evento.preventDefault();

  erroCadastro.className = 'mensagem-erro';
  erroCadastro.textContent = '';

  const dados = {
    primeiro_nome: document.getElementById('primeiro_nome').value,
    ultimo_nome: document.getElementById('ultimo_nome').value,
    curso: document.getElementById('curso').value,
    classe: document.getElementById('classe').value,
    sala: document.getElementById('sala').value,
    periodo: document.getElementById('periodo').value,
    nome_usuario: document.getElementById('nome_usuario').value,
    senha: document.getElementById('senha').value
  };

  try {
    await api('/cadastro', { method: 'POST', body: dados });

    window.location.href = '/rede.html';
  } catch (erro) {
    erroCadastro.textContent = erro.message;
    erroCadastro.className = 'mensagem-erro mostrar';
  }
});
