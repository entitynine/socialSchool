async function api(caminho, opcoes = {}) {
  const resposta = await fetch('/api' + caminho, {
    method: opcoes.method || 'GET',
    headers: { 'Content-Type': 'application/json' },

    body: opcoes.body ? JSON.stringify(opcoes.body) : undefined
  });

  const dados = await resposta.json().catch(() => ({}));

  if (!resposta.ok) {
    const erro = new Error(dados.erro || 'Algo deu errado. Tente de novo.');
    erro.status = resposta.status;
    throw erro;
  }
  return dados;
}

let timerToast = null;
function mostrarToast(texto, tipo = '') {
  let caixa = document.getElementById('toast');
  if (!caixa) {
    caixa = document.createElement('div');
    caixa.id = 'toast';
    document.body.appendChild(caixa);
  }
  caixa.textContent = texto;
  caixa.className = 'mostrar ' + tipo;
  clearTimeout(timerToast);
  timerToast = setTimeout(() => { caixa.className = ''; }, 3200);
}

function iniciais(nome) {
  const partes = String(nome || '?').trim().split(' ');
  const primeira = partes[0] ? partes[0][0] : '?';
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : '';
  return (primeira + ultima).toUpperCase();
}

function criarAvatar(nome, classesExtras = '') {
  const div = document.createElement('div');
  div.className = 'avatar ' + classesExtras;
  div.textContent = iniciais(nome);
  return div;
}

function tempoAtras(dataIso) {
  const data = new Date(dataIso);
  const segundos = Math.floor((Date.now() - data.getTime()) / 1000);

  if (segundos < 60) return 'agora mesmo';
  if (segundos < 3600) return 'há ' + Math.floor(segundos / 60) + ' min';
  if (segundos < 86400) return 'há ' + Math.floor(segundos / 3600) + ' h';
  if (segundos < 172800) return 'ontem';
  return data.toLocaleDateString('pt-BR');
}

function criar(tag, classe, texto) {
  const elemento = document.createElement(tag);
  if (classe) elemento.className = classe;
  if (texto !== undefined && texto !== null) elemento.textContent = texto;
  return elemento;
}

function conectarSocket(aoReceberAviso) {
  const socket = io();
  socket.on('atualizar', () => {
    aoReceberAviso();
  });
}
