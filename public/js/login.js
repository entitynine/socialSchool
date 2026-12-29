const formLogin = document.getElementById('formLogin');
const erroLogin = document.getElementById('erroLogin');

formLogin.addEventListener('submit', async (evento) => {
  evento.preventDefault();

  erroLogin.className = 'mensagem-erro';
  erroLogin.textContent = '';

  const nomeUsuario = document.getElementById('nome_usuario').value;
  const senha = document.getElementById('senha').value;

  try {
    const resposta = await api('/login', {
      method: 'POST',
      body: { nome_usuario: nomeUsuario, senha: senha }
    });

    if (resposta.papel === 'admin') {
      window.location.href = '/admin.html';
    } else {
      window.location.href = '/rede.html';
    }
  } catch (erro) {
    erroLogin.textContent = erro.message;
    erroLogin.className = 'mensagem-erro mostrar';
  }
});
