using System.Text.Json;
using System.Text.Json.Serialization;

namespace PokeIdlePainel;

/// <summary>Uma conta do jogo aberta no painel. Cada uma tem o seu próprio perfil do WebView2 (cookies e login separados).</summary>
public sealed class AccountConfig
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..12];
    public string Name { get; set; } = "Conta";
    public bool Muted { get; set; } = true;
    public AccountAutomation Automation { get; set; } = new();
}

/// <summary>Tudo o que o painel guarda. Fica só neste PC, em PokeIdlePainel\painel.json na pasta do usuário.</summary>
public sealed class DeckConfig
{
    /// <summary>Limite das regras do pokeidle.io (seção 5 dos Termos): até 4 contas por pessoa.</summary>
    public const int MaxAccounts = 4;

    public const string GameUrl = "https://pokeidle.io/app";

    static readonly string? CustomFolder = Environment.GetEnvironmentVariable("POKEIDLE_PAINEL_DADOS");

    /// <summary>A variável POKEIDLE_PAINEL_DADOS troca a pasta (para testes ou para levar num pendrive).</summary>
    public static bool IsCustomFolder => !string.IsNullOrEmpty(CustomFolder);

    /// <summary>Fora de AppData de propósito: ver <see cref="OldData"/>.</summary>
    public static string DataFolder { get; } = IsCustomFolder
        ? Path.GetFullPath(CustomFolder!)
        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "PokeIdlePainel");

    public static string WebViewFolder => Path.Combine(DataFolder, "WebView2");

    static string ConfigPath => Path.Combine(DataFolder, "painel.json");

    public static bool Exists => File.Exists(ConfigPath);

    static readonly JsonSerializerOptions JsonOptions = new() { WriteIndented = true };

    public List<AccountConfig> Accounts { get; set; } = new();

    /// <summary>Zoom das contas em "Ver todas", 0.25 a 3.0. No arquivo chama "Zoom", como na versão 1.0.</summary>
    [JsonPropertyName("Zoom")]
    public double GridZoom { get; set; } = 1.0;

    /// <summary>Zoom da conta aberta sozinha e da Hunt, 0.25 a 3.0.</summary>
    public double SingleZoom { get; set; } = 1.0;

    public GridLayout GridLayout { get; set; }

    /// <summary>Aba aberta: 0 = Ver todas, 1 a 4 = Tela, 5 = Hunt, 6 = Automático.</summary>
    public int SelectedTab { get; set; }

    public int? WindowWidth { get; set; }
    public int? WindowHeight { get; set; }
    public bool WindowMaximized { get; set; }

    /// <summary>Trava a pasta de dados enquanto o painel está aberto. Devolve null se outra janela já a usa.</summary>
    public static FileStream? TryLock()
    {
        Directory.CreateDirectory(DataFolder);
        try
        {
            return new FileStream(Path.Combine(DataFolder, "painel.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
        }
        catch (IOException)
        {
            return null;
        }
    }

    public static DeckConfig Load()
    {
        DeckConfig config;
        try
        {
            config = File.Exists(ConfigPath)
                ? JsonSerializer.Deserialize<DeckConfig>(File.ReadAllText(ConfigPath), JsonOptions) ?? new DeckConfig()
                : new DeckConfig();
        }
        catch (Exception ex) when (ex is JsonException or IOException)
        {
            // Arquivo corrompido: guarda uma cópia para o usuário e começa do zero, sem perder os logins (estão nos perfis).
            try { File.Copy(ConfigPath, ConfigPath + ".corrompido", overwrite: true); } catch (IOException) { }
            config = new DeckConfig();
        }

        if (config.Accounts.Count == 0)
            config.Accounts.Add(new AccountConfig { Name = "Conta 1" });
        if (config.Accounts.Count > MaxAccounts)
            config.Accounts = config.Accounts.Take(MaxAccounts).ToList();
        config.GridZoom = Math.Clamp(config.GridZoom, 0.25, 3.0);
        config.SingleZoom = Math.Clamp(config.SingleZoom, 0.25, 3.0);
        // Aba de uma conta que não existe mais (ou valor inválido): volta para "Ver todas".
        if (config.SelectedTab is not (MaxAccounts + 1 or MaxAccounts + 2) &&(config.SelectedTab < 0 || config.SelectedTab > config.Accounts.Count))
            config.SelectedTab = 0;
        return config;
    }

    public void Save()
    {
        Directory.CreateDirectory(DataFolder);
        var tmp = ConfigPath + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(this, JsonOptions));
        File.Move(tmp, ConfigPath, overwrite: true);
    }
}
