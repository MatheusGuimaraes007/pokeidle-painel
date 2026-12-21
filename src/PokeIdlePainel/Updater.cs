using System.Net.Http;
using System.Security.Cryptography;
using System.Text.Json;

namespace PokeIdlePainel;

public sealed record NewVersion(Version Version, string Url, string Sha256);

/// <summary>
/// Procura versões novas nos Releases do GitHub e troca o programa. Os logins ficam em outra pasta e não são tocados.
/// Só aceita o arquivo do repositório oficial, com a assinatura (SHA-256) que o GitHub informa.
/// </summary>
public sealed class Updater(HttpClient http, string feedUrl, string downloadPrefix)
{
    const string Repository = "MatheusGuimaraes007/pokeidle-painel";
    const string FileName = "PokeIdlePainel.exe";

    public const string DownloadPage = $"https://github.com/{Repository}/releases/latest";

    static string NewFile(string exe) => exe + ".novo";
    static string OldFile(string exe) => exe + ".antigo";

    public static Updater Create()
    {
        var http = new HttpClient { Timeout = TimeSpan.FromMinutes(15) };
        http.DefaultRequestHeaders.UserAgent.ParseAdd("PokeIdlePainel");
        // Só o teste de ponta a ponta usa esta variável, para atualizar a partir de um servidor de mentira.
        return Environment.GetEnvironmentVariable("POKEIDLE_PAINEL_TESTE_ATUALIZACAO") is { Length: > 0 } test
            ? new Updater(http, test, test)
            : new Updater(http, $"https://api.github.com/repos/{Repository}/releases/latest", $"https://github.com/{Repository}/releases/download/");
    }

    /// <summary>Devolve null se não há versão nova ou se não deu para saber (sem internet, por exemplo).</summary>
    public async Task<NewVersion?> CheckAsync(Version current)
    {
        try
        {
            using var doc = JsonDocument.Parse(await http.GetStringAsync(feedUrl));
            if (!Version.TryParse(Text(doc.RootElement, "tag_name")?.TrimStart('v'), out var version)) return null;
            if (version <= new Version(current.Major, current.Minor, current.Build)) return null;
            foreach (var asset in doc.RootElement.GetProperty("assets").EnumerateArray())
            {
                if (Text(asset, "name") == FileName
                    && Text(asset, "browser_download_url") is { } url && url.StartsWith(downloadPrefix, StringComparison.Ordinal)
                    && Text(asset, "digest") is { } digest && digest.StartsWith("sha256:", StringComparison.Ordinal))
                    return new NewVersion(version, url, digest["sha256:".Length..]);
            }
            return null;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException)
        {
            return null;
        }
    }

    static string? Text(JsonElement element, string name) => element.TryGetProperty(name, out var value) ? value.GetString() : null;

    /// <summary>Baixa ao lado do programa e confere a assinatura. O programa em uso não muda.</summary>
    public async Task DownloadAsync(NewVersion version, string exe, IProgress<int> progress)
    {
        var file = NewFile(exe);
        try
        {
            string hash;
            using (var response = await http.GetAsync(version.Url, HttpCompletionOption.ResponseHeadersRead))
            {
                response.EnsureSuccessStatusCode();
                var total = response.Content.Headers.ContentLength ?? 0;
                await using var source = await response.Content.ReadAsStreamAsync();
                await using var target = File.Create(file);
                using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
                var buffer = new byte[1 << 17];
                long done = 0;
                for (int read; (read = await source.ReadAsync(buffer)) > 0;)
                {
                    sha.AppendData(buffer, 0, read);
                    await target.WriteAsync(buffer.AsMemory(0, read));
                    done += read;
                    if (total > 0) progress.Report((int)(done * 100 / total));
                }
                hash = Convert.ToHexString(sha.GetHashAndReset());
            }
            if (!hash.Equals(version.Sha256, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("O arquivo baixado não é igual ao publicado.");
        }
        catch
        {
            File.Delete(file);
            throw;
        }
    }

    /// <summary>Põe o arquivo baixado no lugar do programa. O Windows deixa renomear um programa aberto, mas não apagar.</summary>
    public static void Swap(string exe)
    {
        File.Move(exe, OldFile(exe), overwrite: true);
        try
        {
            File.Move(NewFile(exe), exe);
        }
        catch
        {
            File.Move(OldFile(exe), exe);
            throw;
        }
    }

    /// <summary>Apaga o que sobrou de uma atualização anterior.</summary>
    public static void CleanUp(string exe)
    {
        foreach (var file in new[] { OldFile(exe), NewFile(exe) })
        {
            try
            {
                File.Delete(file);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                // A versão anterior ainda está fechando: fica para a próxima abertura.
            }
        }
    }
}
