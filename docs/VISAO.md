# CapiCasa — o que é e o que pode virar

## Em uma frase

Uma capivara que mora na sua casa, escuta o que você fala e resolve — dos arquivos do Mac
às luzes da sala.

## O que ela já é hoje

Um bichinho animado que flutua na tela do Mac com o motor do Claude Code por dentro. Você
fala, ela entende, executa e responde em voz alta. Tem quatro carinhas conforme o que está
fazendo, uma trava que pergunta antes de apagar qualquer coisa, e as conversas ficam
gravadas no mesmo lugar do Claude Code Desktop.

## O que ela pode virar

Uma assistente de casa de verdade — que acende luz, liga a cafeteira, avisa que a conta
vence amanhã e sabe quem chegou. Com o corpo dela numa mesa da sala, não numa janela do
computador.

---

## A ideia que faz isso funcionar: três cérebros, não um

A tentação é escolher entre "LLM local" e "nuvem". A resposta certa é: **os dois, com
tarefas diferentes**. Cada pedido cai na camada mais barata que dá conta.

```
  Você fala
      │
      ▼
┌─────────────────────────────────────────────────────────────┐
│  1. REFLEXO         "acende a luz da sala"                  │
│     ~100 ms · sem LLM · sem internet · custo zero           │
│     Frases de casa viram comando direto. Nada de IA aqui —  │
│     ligar uma lâmpada não precisa de raciocínio.            │
└─────────────────────────────────────────────────────────────┘
      │ não é um comando conhecido?
      ▼
┌─────────────────────────────────────────────────────────────┐
│  2. CABEÇA PEQUENA  "que horas o mercado fecha?"            │
│     ~1-2 s · LLM local (3B) · sem internet · custo zero     │
│     Conversa, lembretes, contas, listas. Funciona na queda  │
│     de internet e nunca manda sua voz para lugar nenhum.    │
└─────────────────────────────────────────────────────────────┘
      │ é tarefa séria?
      ▼
┌─────────────────────────────────────────────────────────────┐
│  3. CABEÇA GRANDE   "arruma o relatório do mês e me manda"  │
│     ~5-30 s · Claude · precisa de internet · custo por uso  │
│     Código, pesquisa, arquivos, decisão difícil.            │
└─────────────────────────────────────────────────────────────┘
```

**Por que isso importa:** 90% do que se pede a uma assistente de casa é a camada 1. Se
tudo passasse pelo Claude, cada "acende a luz" custaria dinheiro e 3 segundos de espera.
Se tudo fosse local, ela seria burra na hora que você precisa dela esperta.

---

## Como ela fica montada

```
        ┌────────────────────────────┐
        │   O corpo (na sala)        │
        │   tela + microfone + som   │
        └─────────────┬──────────────┘
                      │ Wi-Fi
        ┌─────────────┴──────────────┐
        │   O cérebro                │
        │   camadas 1 e 2 + Zigbee   │
        └──────┬──────────────┬──────┘
               │              │
      ┌────────┴──────┐  ┌────┴──────────┐
      │  A casa       │  │  O Mac        │
      │  luzes,       │  │  Claude,      │
      │  tomadas,     │  │  seus         │
      │  sensores     │  │  projetos     │
      └───────────────┘  └───────────────┘
```

O cérebro pode ser o próprio Mac (mais barato, começa hoje) ou um Raspberry Pi dedicado
(independente, sempre ligado). Ver [HARDWARE.md](HARDWARE.md).

---

## O que ela vai saber fazer

### Casa

- Acender, apagar e regular luzes por cômodo
- Ligar e desligar o que estiver na tomada inteligente
- Agir sozinha: "chegou alguém e está escuro → acende a entrada"
- Avisar do que importa: porta aberta, consumo estranho, geladeira desligada

### Rotina

- Anotar lista de mercado, recados e contas por voz
- Avisar de manhã o que vence hoje e o que tem na agenda
- Lembrar de coisas com contexto ("quando eu chegar em casa, me lembra de...")

### Trabalho

- Tudo o que o Claude Code já faz: mexer nos projetos, escrever código, organizar arquivos
- Ponte para o celular, para você mandar tarefa de longe

### Personalidade

- Reagir ao que acontece (você chegou, é tarde, está sozinha há horas)
- Dormir quando a casa dorme
- Ter opinião curta, sem bajulação

---

## O que ela nunca vai ser

Vale escrever, para não gastar dinheiro à toa:

- **Não vai ter a inteligência do Claude rodando local.** Um modelo que cabe num
  computador de R$ 1.000 é bom para conversa e comando, não para trabalho de verdade.
  Por isso a camada 3 existe.
- **Não vai entender você do quarto ao lado com a TV ligada.** Microfone tem limite
  físico. Um bom array pega ~4 metros em ambiente calmo.
- **Não vai substituir interruptor.** Vai somar. Ninguém quer ficar mudo no escuro
  porque o Wi-Fi caiu — por isso a camada 1 funciona offline.

---

## Princípios que guiam as decisões

1. **A casa é sua, os dados são seus.** O que dá para fazer local, é feito local. A voz
   não sai de casa por padrão.
2. **Ela nunca apaga nada sem perguntar.** A trava é o que permite dar liberdade ao resto.
3. **Cada camada é substituível.** Trocar de LLM, de TTS ou de placa não deve reescrever
   o projeto.
4. **Funciona sem internet** para o que é essencial.
5. **Fofa, não corporativa.** É uma capivara de capacete, não um painel de controle.

---

## Estado de hoje

| Peça | Situação |
|---|---|
| Capivara animada no Mac | ✅ pronta |
| Motor Claude Code | ✅ pronto (falta você autenticar o CLI) |
| Fala | ✅ pronta — melhora muito com a voz Premium |
| Escuta | ✅ pronta — falta instalar o Whisper local |
| Trava de segurança | ✅ pronta e testada |
| Ajustes na interface | ✅ prontos |
| Lixeira (apagar não é definitivo) | ✅ pronta e testada |
| Telegram | ⬜ próximo |
| Casa inteligente | ⬜ depende das compras |
| LLM local | ⬜ caminho aberto no código, é escrever um arquivo |
| Corpo físico | ⬜ depende das compras |

O caminho daqui até lá está em [ROTEIRO.md](ROTEIRO.md).
