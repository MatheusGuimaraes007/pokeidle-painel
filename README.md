# PokeIdle Painel

Painel para Windows que abre até 4 contas do [pokeidle.io](https://pokeidle.io) numa janela só, cada uma com o login separado.

Projeto independente, sem vínculo com o pokeidle.io, a Nintendo ou a The Pokémon Company.

## O que faz

- **Ver todas:** até 4 contas em grade. É o limite por pessoa nos [Termos do jogo](https://pokeidle.io/terms), seção 5; passar disso dá banimento permanente.
- **Tela 1 a 4:** uma conta só, ocupando o painel inteiro. As outras continuam rodando atrás e nada recarrega ao trocar de aba.
- **Hunt:** ranking das melhores hunts para o seu pokémon (ver abaixo).
- Um perfil do WebView2 por conta: cookies e logins não se misturam e continuam salvos ao fechar o painel.
- Zoom (um para a grade, outro para a tela cheia), som por conta ou de todas, recarregar e renomear (dois cliques no nome).
- **⋯ → Sair da conta** apaga o login só daquela conta neste PC.

O painel não automatiza nada no jogo. Use as automações do próprio pokeidle.io (revive, poção, venda de loot).

## Hunt

Escolha a conta e o pokémon (por padrão, o que está em campo). Para cada hunt a tela estima XP/h do pokémon e do treinador, ouro/h,
abates/h, tempo por abate, quanto o golpe mais forte do selvagem tira da sua vida, mortes/h e o seu melhor golpe ali.
Depois de 2 minutos na mesma hunt, mostra também os abates/h medidos de verdade, para comparar com a estimativa.

- A conta usa as fórmulas que o jogo publica na Poképédia e os módulos de regras e o catálogo que ele serve, então segue as atualizações.
- É uma estimativa para um selvagem médio. Não conta o tempo de voltar depois de cair, o de captura, nem o bônus de ouro de eventos.
- "Alvos por golpe" no automático usa 1, ou 4 se o pokémon tem o TM AoE. O 4 é um palpite: ajuste comparando com o medido.
- É só leitura: para trocar de hunt, use o mapa do jogo.

## Seus dados

Tudo fica em `PokeIdlePainel`, na sua pasta de usuário (`C:\Users\<você>\PokeIdlePainel`): a configuração em `painel.json` e os logins em `WebView2`.
Na primeira abertura, o painel copia para lá as contas da versão 1.0, que ficavam em `%LOCALAPPDATA%\PokeIdlePainel`.

O código do painel não lê senhas nem cookies e não envia dados; quem acessa a internet são as páginas abertas no WebView2.
Para a tela de Hunt, ele lê as mensagens que o jogo manda para as contas abertas, usa só três tipos (entrada no jogo, estado da
conta e batalha) e descarta as outras, inclusive a que renova o login. Isso fica na memória e some ao fechar o painel.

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

O último abre o painel de verdade fora da tela, com uma pasta de dados própria, e confere as abas, a Hunt e o login depois de reabrir.
