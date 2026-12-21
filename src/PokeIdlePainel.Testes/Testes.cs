using System.Drawing;
using PokeIdlePainel;

public sealed class OldDataTests : IDisposable
{
    readonly string _root = Directory.CreateTempSubdirectory("painel-testes-").FullName;

    public void Dispose() => Directory.Delete(_root, recursive: true);

    string Write(string relative, string text = "x")
    {
        var path = Path.Combine(_root, relative);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, text);
        return path;
    }

    [Fact]
    public void Sem_dados_antigos_nao_acha_nada() => Assert.Null(OldData.Find(_root));

    [Fact]
    public void Acha_a_pasta_normal_e_a_copia_privada_de_um_app_e_prefere_a_mais_recente()
    {
        var normal = Write(@"PokeIdlePainel\painel.json");
        var privada = Write(@"Packages\Algum_app\LocalCache\Local\PokeIdlePainel\painel.json");
        File.SetLastWriteTimeUtc(normal, new DateTime(2026, 1, 1));
        File.SetLastWriteTimeUtc(privada, new DateTime(2026, 1, 2));
        Assert.Equal(Path.GetDirectoryName(privada), OldData.Find(_root));
        File.SetLastWriteTimeUtc(normal, new DateTime(2026, 1, 3));
        Assert.Equal(Path.GetDirectoryName(normal), OldData.Find(_root));
    }

    [Fact]
    public void Em_uso_enquanto_o_navegador_segura_a_trava()
    {
        var pasta = Path.Combine(_root, "velho");
        Assert.False(OldData.InUse(pasta));
        var trava = Write(@"velho\WebView2\EBWebView\lockfile");
        using (new FileStream(trava, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) 
        {
            Assert.True(OldData.InUse(pasta));
        }
        Assert.False(OldData.InUse(pasta));
    }

    [Fact]
    public void Copia_config_e_logins_mas_nao_o_cache_e_mantem_a_pasta_antiga()
    {
        Write(@"velho\painel.json", "config");
        Write(@"velho\WebView2\EBWebView\Local State", "chave");
        Write(@"velho\WebView2\EBWebView\WV2Profile_conta_a\Local Storage\leveldb\1.log", "login");
        Write(@"velho\WebView2\EBWebView\WV2Profile_conta_a\Cache\Cache_Data\f_1");
        Write(@"velho\WebView2\EBWebView\WV2Profile_conta_a\Code Cache\js\x");
        Write(@"velho\WebView2\EBWebView\Subresource Filter\y");
        var novo = Path.Combine(_root, "novo");

        OldData.Copy(Path.Combine(_root, "velho"), novo);

        var web = Path.Combine(novo, "WebView2", "EBWebView");
        Assert.Equal("config", File.ReadAllText(Path.Combine(novo, "painel.json")));
        Assert.Equal("chave", File.ReadAllText(Path.Combine(web, "Local State")));
        Assert.Equal("login", File.ReadAllText(Path.Combine(web, "WV2Profile_conta_a", "Local Storage", "leveldb", "1.log")));
        Assert.False(Directory.Exists(Path.Combine(web, "WV2Profile_conta_a", "Cache")));
        Assert.False(Directory.Exists(Path.Combine(web, "WV2Profile_conta_a", "Code Cache")));
        Assert.False(Directory.Exists(Path.Combine(web, "Subresource Filter")));
        Assert.True(File.Exists(Path.Combine(_root, @"velho\painel.json")));
    }
}

public class GameMessageTests
{
    static string Frame(string payload) =>
        System.Text.Json.JsonSerializer.Serialize(new { requestId = "1", response = new { opcode = 1, payloadData = payload } });

    [Theory]
    [InlineData("""{"t":"welcome","hunts":[]}""")]
    [InlineData("""{"x":1,"t":"estado","estado":{}}""")]
    [InlineData("""{"t":"batalha","ev":[]}""")]
    [InlineData("""{"t":"erro","chave":"x"}""")]
    [InlineData("""{"t":"captcha.pedir"}""")]
    [InlineData("""{"t":"captcha.ok"}""")]
    public void Passa_so_o_que_o_painel_usa(string payload) => Assert.Equal(payload, GameMessage.FromFrame(Frame(payload)));

    [Theory]
    [InlineData("""{"t":"sessao.renovada","token":"segredo"}""")]
    [InlineData("""{"t":"chat","x":{"t":"estado"}}""")]
    [InlineData("""["t","estado"]""")]
    [InlineData("""{"t":5}""")]
    [InlineData("isto nao e json")]
    [InlineData("")]
    public void Descarta_o_resto_inclusive_o_token_da_sessao(string payload) => Assert.Null(GameMessage.FromFrame(Frame(payload)));
}

public sealed class UpdaterTests : IDisposable
{
    const string Fonte = "https://exemplo.test/ultima";
    const string Pasta = "https://exemplo.test/arquivos/";
    static readonly byte[] Novo = "programa novo"u8.ToArray();
    static readonly string Assinatura = Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(Novo));

    readonly string _root = Directory.CreateTempSubdirectory("painel-testes-").FullName;
    string Exe => Path.Combine(_root, "Painel.exe");

    public UpdaterTests() => File.WriteAllText(Exe, "programa antigo");
    public void Dispose() => Directory.Delete(_root, recursive: true);

    sealed class Rede(string json) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage pedido, CancellationToken _) => Task.FromResult(
            pedido.RequestUri!.AbsoluteUri == Fonte ? new HttpResponseMessage { Content = new StringContent(json) }
            : new HttpResponseMessage { Content = new ByteArrayContent(Novo) });
    }

    static string Json(string versao = "v1.4.0", string nome = "PokeIdlePainel.exe", string url = Pasta + "x.exe", string? assinatura = null) =>
        System.Text.Json.JsonSerializer.Serialize(new
        {
            tag_name = versao,
            assets = new[] { new { name = nome, browser_download_url = url, digest = "sha256:" + (assinatura ?? Assinatura) } },
        });

    static Updater Criar(string json) => new(new HttpClient(new Rede(json)), Fonte, Pasta);
    static readonly Version Atual = new(1, 3, 0, 0);

    [Fact]
    public async Task Acha_uma_versao_mais_nova() => Assert.Equal(new Version(1, 4, 0), (await Criar(Json()).CheckAsync(Atual))?.Version);

    [Theory]
    [InlineData("v1.3.0"), InlineData("v1.2.9"), InlineData("teste")]
    public async Task Ignora_versao_igual_antiga_ou_estranha(string versao) => Assert.Null(await Criar(Json(versao)).CheckAsync(Atual));

    [Fact]
    public async Task Ignora_arquivo_de_outro_lugar_ou_sem_o_programa()
    {
        Assert.Null(await Criar(Json(url: "https://outro.test/x.exe")).CheckAsync(Atual));
        Assert.Null(await Criar(Json(nome: "outro.exe")).CheckAsync(Atual));
        Assert.Null(await Criar("""{"tag_name":"v9.0.0","assets":[{"name":"PokeIdlePainel.exe"}]}""").CheckAsync(Atual));
        Assert.Null(await Criar("""{"message":"rate limit"}""").CheckAsync(Atual));
        Assert.Null(await Criar("isto nao e json").CheckAsync(Atual));
    }

    [Fact]
    public async Task Baixa_confere_e_troca_o_programa()
    {
        var atualizador = Criar(Json());
        await atualizador.DownloadAsync((await atualizador.CheckAsync(Atual))!, Exe, new Progress<int>());
        Assert.Equal("programa antigo", File.ReadAllText(Exe)); // só troca na hora de reabrir
        Updater.Swap(Exe);
        Assert.Equal(Novo, File.ReadAllBytes(Exe));
        Updater.CleanUp(Exe);
        Assert.Equal([Exe], Directory.GetFiles(_root));
    }

    [Fact]
    public async Task Arquivo_diferente_do_publicado_nao_e_usado()
    {
        var atualizador = Criar(Json(assinatura: new string('0', 64)));
        var versao = (await atualizador.CheckAsync(Atual))!;
        await Assert.ThrowsAsync<InvalidDataException>(() => atualizador.DownloadAsync(versao, Exe, new Progress<int>()));
        Assert.Equal([Exe], Directory.GetFiles(_root));
    }

    [Fact]
    public void Se_a_troca_falha_o_programa_antigo_continua_no_lugar()
    {
        Assert.ThrowsAny<IOException>(() => Updater.Swap(Exe)); // não há arquivo novo
        Assert.Equal("programa antigo", File.ReadAllText(Exe));
    }
}

public class AutomationTests
{
    static readonly DateTime Agora = new(2026, 12, 21, 12, 0, 0);

    static AccountAutomation Config(bool ligada = true, bool regra = true) => new()
    {
        Restock = ligada,
        Rules = [new RestockRule { Kind = "ball", Id = 1, On = regra, Below = 50, Buy = 100 }],
    };

    static bool Passa(AccountAutomation config, string tipo = "ball", int id = 1, int quantidade = 100, double segundos = 60) =>
        config.Allows(tipo, id, quantidade, Agora.AddSeconds(-segundos), Agora);

    [Fact]
    public void Passa_a_compra_configurada_ou_menos() => Assert.True(Passa(Config()) && Passa(Config(), quantidade: 1));

    [Fact]
    public void Uma_conta_nova_nao_compra_nada() => Assert.False(Passa(new AccountAutomation()));

    [Fact]
    public void Barra_o_que_nao_foi_configurado()
    {
        Assert.False(Passa(Config(ligada: false)));
        Assert.False(Passa(Config(regra: false)));
        Assert.False(Passa(Config(), tipo: "item"));
        Assert.False(Passa(Config(), id: 2));
        Assert.False(Passa(Config(), quantidade: 101));
        Assert.False(Passa(Config(), quantidade: 0));
        Assert.False(Passa(Config(), quantidade: -5));
        Assert.False(Passa(Config(), segundos: 1));
    }
}

public class TilesTests
{
    static readonly Rectangle Area = new(0, 0, 1000, 600);

    public static TheoryData<int, GridLayout> TodasAsCombinacoes()
    {
        var dados = new TheoryData<int, GridLayout>();
        foreach (var visao in Enum.GetValues<GridLayout>())
            for (var contas = 1; contas <= 4; contas++) dados.Add(contas, visao);
        return dados;
    }

    [Theory]
    [InlineData(GridLayout.Grid), InlineData(GridLayout.Vertical), InlineData(GridLayout.Horizontal)]
    public void Uma_conta_ocupa_tudo(GridLayout visao) => Assert.Equal([Area], Tiles.Layout(Area, 1, visao));

    [Fact]
    public void Na_grade_duas_ficam_lado_a_lado() =>
        Assert.Equal([new Rectangle(0, 0, 500, 600), new Rectangle(500, 0, 500, 600)], Tiles.Layout(Area, 2, GridLayout.Grid));

    [Fact]
    public void Na_grade_com_tres_a_ultima_ocupa_a_linha_de_baixo() =>
        Assert.Equal(new Rectangle(0, 300, 1000, 300), Tiles.Layout(Area, 3, GridLayout.Grid)[2]);

    [Fact]
    public void Na_vertical_quatro_colunas_em_pe() =>
        Assert.Equal([new(0, 0, 250, 600), new(250, 0, 250, 600), new(500, 0, 250, 600), new(750, 0, 250, 600)],
            Tiles.Layout(Area, 4, GridLayout.Vertical));

    [Fact]
    public void Na_horizontal_quatro_faixas_deitadas() =>
        Assert.Equal([new(0, 0, 1000, 150), new(0, 150, 1000, 150), new(0, 300, 1000, 150), new(0, 450, 1000, 150)],
            Tiles.Layout(Area, 4, GridLayout.Horizontal));

    [Theory]
    [MemberData(nameof(TodasAsCombinacoes))]
    public void Cobre_a_area_inteira_mesmo_com_medida_impar(int contas, GridLayout visao)
    {
        var area = new Rectangle(3, 5, 1001, 601);
        var telas = Tiles.Layout(area, contas, visao);
        Assert.Equal(contas, telas.Length);
        Assert.Equal(area.Width * area.Height, telas.Sum(t => t.Width * t.Height));
        Assert.Equal(area, telas.Aggregate(Rectangle.Union));
    }
}
