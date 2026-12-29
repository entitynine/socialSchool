# Rede Social ALPEGA ETESAL

Mini rede social feita para estudo, com **Node.js + Express + Socket.IO + HTML + CSS + JavaScript puro** (sem framework no front-end) e banco **SQLite** (o `node:sqlite` já vem dentro do Node.js).

- O site é público, mas **só vê o feed quem estiver logado**.
- O cadastro só funciona se **primeiro nome, último nome, curso, sala, período e classe** baterem com um aluno que já está na base da escola (e que ainda não tenha conta).
- Existe uma **conta administrativa** que envia comunicados para toda a escola, por curso, classe, sala, período ou para uma única pessoa.

## Como rodar

Precisa do **Node.js 22.5 ou mais novo** (aqui foi usado o Node 24).

Abra o terminal na pasta `rede_social` e rode:

```powershell
npm.cmd install
node server.js
```

> No Windows, se o `npm install` reclamar de script bloqueado (política do PowerShell), use `npm.cmd` em vez de `npm`.

Depois abra no navegador: **http://localhost:3000**

Para parar o servidor, aperte `Ctrl + C` no terminal.

## Contas e dados de teste

O banco começa com 20 alunos fictícios da base e 3 contas já criadas:

| Conta | Senha | O que é |
|---|---|---|
| `admin` | `admin123` | Administração (abre o painel admin) |
| `ana.souza` | `123456` | Aluna Ana Beatriz Souza (Informática, 1º Ano, A, Manhã) |
| `bruno.carvalho` | `123456` | Aluno Bruno Carvalho (Informática, 1º Ano, A, Manhã) |

Para testar o **cadastro**, use um aluno da base que ainda não tem conta. Exemplos:

| Primeiro nome | Último nome | Curso | Classe | Sala | Período |
|---|---|---|---|---|---|
| Elisa | Rocha | Enfermagem | 1º Ano | A | Manhã |
| Carla | Mendes | Informática | 2º Ano | A | Manhã |
| João Vitor | Ramos | Contabilidade | 1º Ano | B | Noite |
| Mariana | Costa | Administração | 1º Ano | A | Tarde |

Pode digitar com maiúscula, minúscula, com ou sem acento: o sistema normaliza antes de comparar. O nome de usuário e a senha você escolhe na hora do cadastro.

No **painel admin** também dá para adicionar novos alunos à base (para testar outros cadastros).

## O que já está funcionando

**Para alunos:**
- Login, cadastro validado pela base, sair
- Feed com posts (texto), curtir/descurtir, comentar, apagar o próprio post
- Denunciar post (vai para o admin)
- Pessoas da escola: ver colegas com curso/turma, seguir/deixar de seguir e **pedir amizade** (aceitar/recusar)
- Notificações (curtida, comentário, novo seguidor, pedido de amizade, comunicado)
- Comunicados recebidos, com "marcar como lido" e contador de não lidos
- Mensagens diretas (1 para 1) — liberadas só para a **mesma turma** ou para **amigos aceitos**
- Layout adaptado para celular (menu deslizante, campos em uma coluna, lista de conversas em faixa horizontal)
- Meu perfil (dados do aluno, seguidores, seguindo)
- Atualização em tempo real pelo Socket.IO (quando alguém posta, comenta, manda mensagem etc. a tela atualiza sozinha)

**Para o admin (`/admin.html`):**
- Enviar comunicado para: toda a escola, por curso, por classe, por sala, por período ou para uma pessoa
- Ver quantos receberam e quantos já leram cada comunicado
- Ver denúncias e decidir: apagar o post ou ignorar
- Ver a base de alunos e adicionar novos alunos
- Cartões com números gerais

## Estrutura dos arquivos

```
rede_social/
├── OIP.webp               logo original da escola
├── package.json           lista de dependencias (express, socket.io, cookie-parser)
├── db.js                  banco SQLite: tabelas + dados de teste
├── server.js              servidor Express: rotas da API + Socket.IO
├── LEIA-ME.md             este arquivo
└── public/                tudo que o navegador recebe
    ├── index.html         tela de login
    ├── cadastro.html      tela de cadastro
    ├── rede.html          a rede social (feed, pessoas, comunicados, mensagens...)
    ├── admin.html         painel da administracao
    ├── css/estilo.css     estilos (cores tiradas do logo: azul, vermelho e branco)
    ├── js/comum.js        funcoes usadas em varias paginas (api, toast, avatar, socket.io)
    ├── js/login.js
    ├── js/cadastro.js
    ├── js/rede.js
    ├── js/admin.js
    └── img/logo.webp      copia do logo usada nas paginas
```

## Como o cadastro e validado

1. A escola mantém a tabela `alunos` (nome, curso, classe, sala, período). No primeiro start, o `db.js` insere 20 alunos fictícios.
2. Na hora do cadastro, `server.js` pega todos os alunos ativos que ainda não têm conta (`reivindicado = 0`), normaliza os textos (sem acento, minúsculo, sem espaço sobrando) e compara com o que foi digitado.
3. Se achar exatamente 1 aluno: cria a conta, marca o aluno como `reivindicado = 1` e faz login.
4. Se não achar ninguém, ou se achar mais de um, o cadastro é recusado com uma mensagem.

## Como o tempo real funciona (Socket.IO)

- As páginas `rede.html` e `admin.html` carregam o arquivo `/socket.io/socket.io.js`, que o próprio servidor Socket.IO entrega automaticamente.
- O navegador conecta com `const socket = io()` (mesma origem e mesma porta 3000) e escuta o evento `"atualizar"`.
- Sempre que algo muda no banco (post, curtida, comentário, mensagem, comunicado, denúncia...), o servidor chama `io.emit('atualizar')`, avisando todos os navegadores conectados de uma vez.
- Ao receber o aviso, o `rede.js`/`admin.js` chama `carregarTudo()`, que busca os dados de novo pela API e redesenha a tela.
- O Socket.IO já reconecta sozinho se a conexão cair, então o `comum.js` só precisa registrar o evento.

## Comunicados: como o publico e resolvido

- O admin escolhe o tipo de público (`todos`, `curso`, `classe`, `sala`, `periodo` ou `pessoa`) e o valor (ex.: `Enfermagem`).
- O servidor descobre os usuários destinatários naquele momento.
- Grava o comunicado e **um registro por destinatário** em `comunicados_destinatarios` (com `lido = 0`).
- Cada destinatário recebe uma notificação e vê o comunicado na aba "Comunicados".

## Mensagens e amizades: como funciona

- **Mesma turma** = mesmo curso, classe, sala e período (comparação sem diferenciar acento nem maiúscula). Quem é da mesma turma pode trocar mensagem direta sem precisar de amizade.
- **Turma diferente**: o botão "Mensagem" fica desativado até virar amigo. Para isso, a pessoa clica em **"Adicionar amigo"**; quem recebeu vê o selo "Quer ser seu amigo" e os botões **"Aceitar"** e **"Recusar"** (e também recebe uma notificação).
- A amizade fica na tabela `amizades` com `status = 'pendente'` ou `'aceita'`. Quando recusa, o pedido é apagado (assim dá para pedir de novo depois).
- A regra fica em uma função só no `server.js` (`podeTrocarMensagens`), usada tanto ao **abrir** a conversa (`GET /api/mensagens/:id`) quanto ao **enviar** (`POST /api/mensagens/:id`). Mesmo que alguém pule a tela e chame a API direto, o servidor bloqueia com erro 403.
- Na aba "Pessoas", cada colega mostra selos: "Mesma turma", "Amigos", "Pedido enviado" ou "Quer ser seu amigo". O contador vermelho do menu "Pessoas" mostra quantos pedidos você ainda não respondeu.

## Como resetar o banco

Pare o servidor (`Ctrl + C`), apague o arquivo `banco.db` e rode `node server.js` de novo. O `db.js` recria as tabelas e os dados de teste.

## Avisos importantes (projeto de estudo)

- As senhas são guardadas com hash **SHA-256**, que é simples de entender mas não é o mais indicado para produção (o ideal seria `scrypt` ou `bcrypt`).
- Não há verificação por e-mail, limite de tentativas de login, CAPTCHA nem recuperação de senha.
- O Socket.IO não confere o cookie de login: ele só recebe um aviso genérico `"atualizar"`; os dados de verdade só são entregues pela API para quem está logado.
- A base de alunos tem só dados fictícios.
- Em um projeto real com menores de idade, seria preciso seguir a LGPD (art. 14) e o ECA Digital (Lei 15.211/2025), com consentimento dos responsáveis, configurações mais protetivas por padrão e moderação humana.

## Problemas comuns

- **`npm` bloqueado no PowerShell**: use `npm.cmd install`.
- **Porta 3000 ocupada**: feche o outro programa que está usando a porta 3000 (ou outro `node server.js` que ficou aberto).
- **`node:sqlite` não encontrado**: atualize o Node.js para 22.5 ou mais novo.
- **Página em branco ou erro no console do navegador**: aperte `F12` no navegador e veja a aba "Console"; normalmente é o servidor que não está rodando.
