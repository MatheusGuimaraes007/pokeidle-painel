<img src="docs/icone.png" width="96" alt="Ícone do PokeIdle Painel">

# PokeIdle Painel

Painel para Windows que abre até 4 contas do [pokeidle.io](https://pokeidle.io) numa janela só, cada uma com o login separado.

Projeto de fã, independente, sem vínculo com o pokeidle.io, a Nintendo ou a The Pokémon Company. Pokémon é marca dos seus donos.

## Instalar

Precisa do Windows 10 ou 11 de 64 bits. Não precisa instalar o .NET.

1. Baixe o **[PokeIdlePainel.exe](https://github.com/MatheusGuimaraes007/pokeidle-painel/releases/latest/download/PokeIdlePainel.exe)**.
2. Coloque o arquivo numa pasta sua, por exemplo `Documentos\PokeIdlePainel`. Não há instalador: é só esse arquivo.
3. Para ter um atalho, clique com o botão direito no arquivo → **Mostrar mais opções** → **Enviar para** → **Área de trabalho**.

O Windows pode mostrar "O Windows protegeu o computador", porque o programa não tem assinatura digital paga. Se você baixou por este link,
clique em **Mais informações** → **Executar assim mesmo**. Se preferir não confiar no arquivo pronto, [compile você mesmo](#compilar).

Se a janela abrir e as contas não carregarem, instale o [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) da Microsoft (o Windows 11 já traz).

## Iniciar

1. Abra o `PokeIdlePainel.exe`.
2. Entre na sua conta do jogo na primeira tela.
3. Clique em **+ Conta** para cada conta a mais (até 4) e entre nela.
4. Use as abas: **Ver todas**, **Tela 1 a 4**, **Hunt** e **Automático**.

Nas próximas vezes é só abrir: os logins ficam salvos.

**Atualizar:** quando sai uma versão nova, aparece o botão **Atualizar para…** no canto de cima. Ele baixa o arquivo, confere se é o mesmo publicado aqui,
troca o programa e abre de novo, com as contas conectadas. A versão 1.2.0 e as anteriores não têm o botão: feche o painel, baixe o arquivo novo
e substitua o antigo; as contas também continuam conectadas.

**Desinstalar:** feche o painel e apague o arquivo e a pasta `C:\Users\<você>\PokeIdlePainel`.

## O que faz

- **Ver todas:** até 4 contas em **Grade**, na **Vertical** (colunas) ou na **Horizontal** (faixas). É o limite por pessoa nos [Termos do jogo](https://pokeidle.io/terms), seção 5; passar disso dá banimento permanente.
- **Tela 1 a 4:** uma conta só, ocupando o painel inteiro. As outras continuam rodando atrás e nada recarrega ao trocar de aba.
- **Hunt:** ranking das melhores hunts para o seu pokémon (ver abaixo).
- **Automático:** compra pokébolas, poções e revives quando estão acabando, e avisa quando uma conta precisa de você (ver abaixo).
- **Eco:** o que você clica em uma conta é clicado em todas (ver abaixo).
- Um perfil do WebView2 por conta: cookies e logins não se misturam e continuam salvos ao fechar o painel.
- Zoom (um para a grade, outro para a tela cheia), som por conta ou de todas, recarregar e renomear (dois cliques no nome).
- **⋯ → Sair da conta** apaga o login só daquela conta neste PC.

Só o reabastecimento e o Eco mexem no jogo, e só depois que você liga. Revive, poção e venda de loot são automações do próprio pokeidle.io.

## Hunt

Escolha a conta, o pokémon (por padrão, o que está em campo) e, se quiser, a região (Kanto, Outland, Johto, Hoenn, Sinnoh…),
que é a mesma aba do mapa do jogo. Para cada hunt a tela estima XP/h do pokémon e do treinador, ouro/h,
abates/h, tempo por abate, quanto o golpe mais forte do selvagem tira da sua vida, mortes/h e o seu melhor golpe ali.
Depois de 2 minutos na mesma hunt, mostra também os abates/h medidos de verdade, para comparar com a estimativa.

- A conta usa as fórmulas que o jogo publica na Poképédia e os módulos de regras e o catálogo que ele serve, então segue as atualizações.
- É uma estimativa para um selvagem médio. Não conta o tempo de voltar depois de cair, o de captura, nem o bônus de ouro de eventos.
- "Alvos por golpe" no automático usa 1, ou 4 se o pokémon tem o TM AoE. O 4 é um palpite: ajuste comparando com o medido.
- A Hunt é só leitura: para trocar de hunt, use o mapa do jogo.

## Automático

Escolha a conta e, para cada pokébola, poção ou revive que a loja do jogo vende por ouro, marque **abaixo de quanto** comprar e **quantos**.
Ligue "Reabastecer sozinho nesta conta". "Copiar para todas as contas" repete a configuração nas outras contas. Começa tudo desligado.

- **Nunca deixar o ouro abaixo de:** o painel para de comprar antes de passar desse valor.
- Funciona com qualquer aba aberta, desde que o painel esteja aberto e a conta conectada.
- Compra pela própria conexão da página, com o mesmo pedido do botão "Comprar" do jogo, no máximo uma compra a cada 5 segundos por conta.
  Se o jogo não confirmar, espera de 1 a 30 minutos antes de tentar de novo.
- **Avisos** (na aba, no nome da conta e piscando na barra de tarefas): verificação humana pedida, conta desconectada, hunt parada por falta
  de poção e revive, mais de 5 minutos fora de hunt, falta de ouro para reabastecer.

A seção 5 dos [Termos do jogo](https://pokeidle.io/terms) permite automação, com limites: até 4 contas, sem explorar falhas e sem sobrecarregar o servidor.
O jogo pode pedir uma verificação humana. O painel nunca responde a ela: para de comprar e avisa você.

## Eco

Ligue **Eco** na barra de cima e o que você clicar ou preencher em uma conta é repetido nas outras. Serve para configurar todas de uma vez.
Ele sempre começa desligado. Desligue quando terminar.

- Procura o mesmo botão em cada conta, não a mesma posição na tela. Se não achar, não clica em nada parecido e avisa na barra.
- Se a opção já está como você deixou na primeira conta, ele não mexe.
- **Não repete:** login, verificação humana, chat, amigos, loja de diamantes, depósito e saque, mercado entre jogadores, venda de pokémon,
  senha e dados da conta, nem o "Sim" das confirmações.
- Botões de um pokémon específico só valem na conta clicada, porque cada conta tem os seus.
- O jogo consegue ver que os cliques repetidos são automáticos; o painel não esconde isso.

## Seus dados

Tudo fica em `PokeIdlePainel`, na sua pasta de usuário (`C:\Users\<você>\PokeIdlePainel`): a configuração em `painel.json` e os logins em `WebView2`.
Na primeira abertura, o painel copia para lá as contas da versão 1.0, que ficavam em `%LOCALAPPDATA%\PokeIdlePainel`.

O código do painel não lê senhas nem cookies e não envia seus dados. Ele consulta o GitHub para saber se há versão nova; o resto da internet é
usado pelas páginas abertas no WebView2.
Para a Hunt e o Automático, ele lê as mensagens que o jogo manda para as contas abertas, usa só seis tipos (entrada no jogo, estado da
conta, batalha, erro e as duas da verificação humana) e descarta as outras, inclusive a que renova o login. Isso fica na memória e some ao fechar o painel.

**Não envie essa pasta para ninguém:** quem tiver os arquivos pode conseguir entrar nas suas contas.

Para usar outra pasta, defina a variável de ambiente `POKEIDLE_PAINEL_DADOS`.

## Compilar

Precisa do [SDK do .NET 10](https://dotnet.microsoft.com/download) e do WebView2 Runtime (já vem no Windows 11).

```powershell
dotnet publish src/PokeIdlePainel -c Release -o dist
```

O programa sai em `dist/PokeIdlePainel.exe` e não precisa do .NET instalado para rodar.

## Testar

Os testes da Hunt precisam do Node 22, do Chrome e de internet: um deles abre a tela com as regras atuais do jogo e avisa se elas mudaram.

```powershell
dotnet test src/PokeIdlePainel.Testes
node --test "src/PokeIdlePainel/tests/*.test.*"
$env:PAINEL_EXE = "$PWD\dist\PokeIdlePainel.exe"; node --test src/PokeIdlePainel/tests/e2e/painel.test.mjs
```

O último abre o painel de verdade fora da tela, com uma pasta de dados própria, e confere as abas, a Hunt, a compra, o Eco, a atualização e o login depois de reabrir.
