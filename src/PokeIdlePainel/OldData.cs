namespace PokeIdlePainel;

/// <summary>
/// Traz a configuração e os logins da versão 1.0, que os guardava em %LOCALAPPDATA%.
/// Essa pasta não serve: se o painel é aberto a partir de um app empacotado (os da Microsoft Store, por exemplo), o
/// Windows troca %LOCALAPPDATA% por uma cópia privada desse app, e os logins somem quando o painel é aberto normalmente.
/// </summary>
public static class OldData
{
    // O navegador baixa ou cria isto de novo; o login não está aqui.
    static readonly string[] CacheFolders = ["Cache", "Code Cache", "GPUCache", "DawnGraphiteCache", "DawnWebGPUCache"];

    /// <summary>A pasta antiga usada por último, na pasta normal ou na cópia privada de algum app. Null se não há.</summary>
    public static string? Find(string localAppData)
    {
        var packages = Path.Combine(localAppData, "Packages");
        var inPackages = Directory.Exists(packages)
            ? Directory.EnumerateDirectories(packages).Select(p => Path.Combine(p, "LocalCache", "Local", "PokeIdlePainel"))
            : [];
        return inPackages.Prepend(Path.Combine(localAppData, "PokeIdlePainel"))
            .Where(f => File.Exists(Path.Combine(f, "painel.json")))
            .MaxBy(f => File.GetLastWriteTimeUtc(Path.Combine(f, "painel.json")));
    }

    /// <summary>O painel antigo ainda está aberto com esta pasta? Copiar nessa hora poderia levar um login pela metade.</summary>
    public static bool InUse(string folder)
    {
        var lockFile = Path.Combine(folder, "WebView2", "EBWebView", "lockfile");
        if (!File.Exists(lockFile)) return false;
        try
        {
            using var _ = new FileStream(lockFile, FileMode.Open, FileAccess.Read, FileShare.None);
            return false;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return true;
        }
    }

    /// <summary>Quem acabou de fechar o painel antigo não precisa ver aviso: o navegador leva uns segundos para soltar a pasta.</summary>
    public static bool WaitUntilFree(string folder, TimeSpan limit)
    {
        var end = DateTime.UtcNow + limit;
        while (InUse(folder))
        {
            if (DateTime.UtcNow >= end) return false;
            Thread.Sleep(200);
        }
        return true;
    }

    /// <summary>Copia sem mexer na pasta antiga. O painel.json vai por último: ele marca que a cópia terminou.</summary>
    public static void Copy(string from, string to)
    {
        var fromWeb = Path.Combine(from, "WebView2", "EBWebView");
        var toWeb = Path.Combine(to, "WebView2", "EBWebView");
        Directory.CreateDirectory(toWeb);
        var state = Path.Combine(fromWeb, "Local State");
        if (File.Exists(state)) File.Copy(state, Path.Combine(toWeb, "Local State"), overwrite: true);
        if (Directory.Exists(fromWeb))
            foreach (var profile in Directory.EnumerateDirectories(fromWeb, "WV2Profile_conta_*"))
                CopyFolder(profile, Path.Combine(toWeb, Path.GetFileName(profile)));
        File.Copy(Path.Combine(from, "painel.json"), Path.Combine(to, "painel.json"), overwrite: true);
    }

    static void CopyFolder(string from, string to)
    {
        Directory.CreateDirectory(to);
        foreach (var file in Directory.EnumerateFiles(from))
            File.Copy(file, Path.Combine(to, Path.GetFileName(file)), overwrite: true);
        foreach (var folder in Directory.EnumerateDirectories(from))
            if (!CacheFolders.Contains(Path.GetFileName(folder)))
                CopyFolder(folder, Path.Combine(to, Path.GetFileName(folder)));
    }
}
