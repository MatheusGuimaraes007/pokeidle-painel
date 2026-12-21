# PokeIdle Painel

Painel para Windows que abre até 4 contas do [pokeidle.io](https://pokeidle.io) numa janela só, cada uma com o login separado.

Projeto independente, sem vínculo com o pokeidle.io, a Nintendo ou a The Pokémon Company.

## O que faz

- Até 4 contas lado a lado. É o limite por pessoa nos [Termos do jogo](https://pokeidle.io/terms), seção 5; passar disso dá banimento permanente.
- Um perfil do WebView2 por conta: cookies e logins não se misturam.
- Zoom e som de todas as contas, som por conta, recarregar e renomear (dois cliques no nome).
- **⋯ → Sair da conta** apaga o login só daquela conta neste PC.

O painel não automatiza nada no jogo. Use as automações do próprio pokeidle.io (revive, poção, venda de loot).

## Seus dados

Tudo fica em `%LOCALAPPDATA%\PokeIdlePainel`: a configuração em `painel.json` e os logins em `WebView2`.
O código do painel não lê senhas nem cookies e não envia dados; quem acessa a internet são as páginas abertas no WebView2.

**Não envie essa pasta para ninguém:** quem tiver os arquivos pode conseguir entrar nas suas contas.

Para usar outra pasta, defina a variável de ambiente `POKEIDLE_PAINEL_DADOS`.

## Compilar

Precisa do [SDK do .NET 10](https://dotnet.microsoft.com/download) e do WebView2 Runtime (já vem no Windows 11).

```powershell
dotnet publish src/PokeIdlePainel -c Release -o dist
```

O programa sai em `dist/PokeIdlePainel.exe` e não precisa do .NET instalado para rodar.
