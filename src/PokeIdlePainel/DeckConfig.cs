using System.Text.Json;

namespace PokeIdlePainel;

/// <summary>Uma conta do jogo aberta no painel. Cada uma tem o seu próprio perfil do WebView2 (cookies e login separados).</summary>
public sealed class AccountConfig
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..12];
    public string Name { get; set; } = "Conta";
    public bool Muted { get; set; } = true;
}

/// <summary>Tudo o que o painel guarda. Fica só neste PC, em %LOCALAPPDATA%\PokeIdlePainel\painel.json.</summary>
public sealed class DeckConfig
{
    /// <summary>Limite das regras do pokeidle.io (seção 5 dos Termos): até 4 contas por pessoa.</summary>
    public const int MaxAccounts = 4;

    public const string GameUrl = "https://pokeidle.io/";

    /// <summary>A variável POKEIDLE_PAINEL_DADOS troca a pasta (para testes ou para levar num pendrive).</summary>
    public static string DataFolder { get; } =
        Environment.GetEnvironmentVariable("POKEIDLE_PAINEL_DADOS") is { Length: > 0 } custom
            ? Path.GetFullPath(custom)
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PokeIdlePainel");

    public static string WebViewFolder => Path.Combine(DataFolder, "WebView2");

    static string ConfigPath => Path.Combine(DataFolder, "painel.json");

    static readonly JsonSerializerOptions JsonOptions = new() { WriteIndented = true };

    public List<AccountConfig> Accounts { get; set; } = new();

    /// <summary>Zoom de todas as contas, 0.25 a 3.0.</summary>
    public double Zoom { get; set; } = 1.0;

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
        config.Zoom = Math.Clamp(config.Zoom, 0.25, 3.0);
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
