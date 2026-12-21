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
            Assert.False(OldData.WaitUntilFree(pasta, TimeSpan.FromMilliseconds(300)));
        }
        Assert.True(OldData.WaitUntilFree(pasta, TimeSpan.Zero));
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
    public void Passa_so_o_que_a_hunt_usa(string payload) => Assert.Equal(payload, GameMessage.FromFrame(Frame(payload)));

    [Theory]
    [InlineData("""{"t":"sessao.renovada","token":"segredo"}""")]
    [InlineData("""{"t":"chat","x":{"t":"estado"}}""")]
    [InlineData("""["t","estado"]""")]
    [InlineData("""{"t":5}""")]
    [InlineData("isto nao e json")]
    [InlineData("")]
    public void Descarta_o_resto_inclusive_o_token_da_sessao(string payload) => Assert.Null(GameMessage.FromFrame(Frame(payload)));
}

public class TilesTests
{
    static readonly Rectangle Area = new(0, 0, 1000, 600);

    [Fact]
    public void Uma_conta_ocupa_tudo() => Assert.Equal([Area], Tiles.Layout(Area, 1));

    [Fact]
    public void Duas_lado_a_lado() =>
        Assert.Equal([new Rectangle(0, 0, 500, 600), new Rectangle(500, 0, 500, 600)], Tiles.Layout(Area, 2));

    [Fact]
    public void Com_tres_a_ultima_ocupa_a_linha_de_baixo() => Assert.Equal(new Rectangle(0, 300, 1000, 300), Tiles.Layout(Area, 3)[2]);

    [Theory]
    [InlineData(1), InlineData(2), InlineData(3), InlineData(4)]
    public void Cobre_a_area_inteira_mesmo_com_medida_impar(int contas)
    {
        var area = new Rectangle(3, 5, 1001, 601);
        var telas = Tiles.Layout(area, contas);
        Assert.Equal(contas, telas.Length);
        Assert.Equal(area.Width * area.Height, telas.Sum(t => t.Width * t.Height));
        Assert.Equal(area, telas.Aggregate(Rectangle.Union));
    }
}
