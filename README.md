# CapiCasa 🦫

Uma capivara que mora no seu computador. Você fala, ela resolve.

Ela é um bichinho animado que flutua na sua tela, escuta o que você diz e executa —
organizar arquivos, mexer nos seus projetos, procurar coisas, escrever código. Por baixo,
o motor é o **Claude Code**; por cima, é só uma capivara de capacete.

<!-- IMAGENS: coloque aqui um print da capivara na tela e um gif dela em ação -->

---

## O que ela faz

| | |
|---|---|
| 🎤 **Escuta você** | fala normal, sem apertar nada — ela percebe quando você parou |
| 🗣️ **Responde em voz alta** | voz neural em português, de graça |
| 📁 **Mexe nos seus arquivos** | organiza, procura, edita, roda comandos |
| 💻 **Escreve código** | é o Claude Code por dentro, com todas as ferramentas dele |
| 🗑️ **Nunca apaga de vez** | tudo que ela apaga vai para uma lixeira reversível por 30 dias |
| 😴 **Sai de cena** | minimiza para a barra de menu, ou dorme quando você pede |

As carinhas dela mudam conforme o trabalho: de capacete quando está parada, de óculos
quando anota o que você falou, com a lupa quando procura, no notebook quando programa.

---

## Instalar

### 1. Baixe a CapiCasa

| Sistema | Arquivo |
|---|---|
| **macOS** (Apple Silicon) | `CapiCasa-1.0.0-arm64.dmg` |
| **macOS** (Intel) | `CapiCasa-1.0.0.dmg` |
| **Windows** | `CapiCasa-Setup-1.0.0.exe` |
| **Linux** | `CapiCasa-1.0.0.AppImage` ou `.deb` |

Na [página de releases](https://github.com/osamucabrales/capicasa-v1/releases).

> **macOS:** como o app não é assinado (o certificado da Apple custa US$ 99/ano), o
> sistema vai avisar que não consegue verificar o desenvolvedor. Para abrir:
> *Ajustes do Sistema → Privacidade e Segurança → role até embaixo → Abrir Assim Mesmo*.
>
> **Windows:** o SmartScreen vai avisar. Clique em *Mais informações → Executar assim mesmo*.
>
> **Linux:** `chmod +x CapiCasa-*.AppImage` antes de abrir.

### 2. Instale o Claude Code

A capivara é o corpo; o Claude Code é o cérebro. Sem ele, ela abre, anima e avisa que
está faltando — mas não pensa.

```bash
npm install -g @anthropic-ai/claude-code
```

Depois rode `claude` no terminal uma vez e faça `/login`. Precisa de uma conta Claude
(plano pago ou créditos de API).

### Ou rode a partir do código

```bash
git clone https://github.com/osamucabrales/capicasa-v1.git
cd capicasa-v1
npm install
npm start
```

---

## Usando

Passe o mouse na capivara e os controles aparecem:

| Controle | O que faz |
|---|---|
| 🎤 amarelo | ela está ouvindo — clique para mutar |
| 🎤 vermelho | está muda |
| **−** | minimiza para a barra de menu |
| **⚙️** | ajustes |
| **✕** | fecha |

Clique nela para ver ou esconder o que ela disse. Arraste para mudar de lugar.
`Esc` interrompe. `⌘⇧C` (ou `Ctrl+Shift+C`) muta e desmuta.

---

## Segurança

Ela roda no seu computador, com acesso aos seus arquivos. Três coisas seguram a barra.

### 1. Ela pergunta antes — este é o padrão

Recém-instalada, a CapiCasa **lê e pesquisa sozinha**, mas pede sua confirmação antes de
escrever um arquivo ou rodar um comando. Você vê exatamente o que ela vai fazer e
responde *Pode fazer* ou *Deixa quieto*.

Se quiser mais fluidez, **⚙️ → Como ela age → Ela age sozinha**. Aí ela faz tudo sem
pedir licença — recomendado só depois que você já conhece o que ela faz.

### 2. Apagar não é definitivo

Nos dois modos, quando ela apaga algo o arquivo vai para `~/.capicasa/lixeira/`, com a
data e o lugar de origem guardados. Some sozinho depois de 30 dias, e é só pedir:
*"restaura o que você apagou"*.

Pastas que ela nunca engole inteiras: sua pasta pessoal, Desktop, Documentos, Downloads,
`/`, `/System`, `/Applications`.

### 3. O que é caro de desfazer sempre para e pergunta

`sudo`, formatar disco, `git push --force`, publicar pacote, enviar mensagem ou e-mail
por você, mexer nas suas chaves em `~/.ssh` — em qualquer modo, ela para e pergunta.

As regras estão em [`src/engine/guardas.js`](src/engine/guardas.js), em português e fáceis
de mudar. `npm test` roda 85 verificações que provam que essa proteção está de pé.

---

## A voz

Já vem pronta: voz **neural em português, de graça e sem cadastro**. Três vozes
(Francisca, Thalita e Antonio) em **⚙️ → Voz dela**. Se a internet cair, ela troca sozinha
para a voz do sistema e continua falando.

Para ela te **ouvir**, escolha um caminho:

| Opção | Custo | Offline |
|---|---|---|
| **Whisper local** — `bash instalar-voz-local.sh` | grátis | ✅ |
| **Whisper da OpenAI** — chave em `~/.capicasa/config.json` | ~US$ 0,006/min | ❌ |

Sem nenhum dos dois, você conversa com ela digitando.

---

## Como funciona por dentro

```
src/
  main.js              a janela flutuante e a barra de menu
  engine/
    agente.js          a pessoa: quem ela é e o que não faz sem perguntar
    cerebros/          quem pensa por ela — trocável
    ferramentas.js     o que ela sabe fazer
    guardas.js         a trava
    lixeira.js         apagar não é definitivo
    voz.js             a fala
    ouvidos.js         a escuta
  renderer/            a capivara na tela
```

O cérebro é uma peça isolada atrás de um contrato de quatro métodos. Trocar o Claude por
um modelo local (Ollama) é escrever um arquivo — o contrato e um esboço pronto estão em
[`src/engine/cerebros/README.md`](src/engine/cerebros/README.md).

Para onde o projeto vai: [`docs/VISAO.md`](docs/VISAO.md).

---

## Perguntas

**Ela manda meus arquivos para algum lugar?**
O que você fala vai para o Claude (como em qualquer uso do Claude Code) e, se você usar a
voz neural, o texto das respostas passa pelo serviço de síntese da Microsoft. Com o
Whisper local instalado, sua voz não sai da máquina. As conversas ficam gravadas só no seu
computador, em `~/.claude/projects/`.

**Preciso pagar alguma coisa?**
A CapiCasa é grátis. O Claude Code precisa de uma conta Claude. A voz é grátis.

**Funciona sem internet?**
A escuta sim, com Whisper local. A fala cai para a voz do sistema. O cérebro não —
o Claude precisa de internet.

**As conversas aparecem no Claude Code Desktop?**
Sim. Ela grava no mesmo formato e no mesmo lugar.

---

MIT. As fontes em `assets/fontes/` são SIL OFL — veja `assets/fontes/LICENCA.md`.
