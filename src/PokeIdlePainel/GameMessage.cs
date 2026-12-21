using System.Text.Json;

namespace PokeIdlePainel;

/// <summary>
/// Escolhe, entre as mensagens que o jogo manda para a página, só as que as abas Hunt e Automático usam.
/// Todo o resto é descartado, inclusive "sessao.renovada", que leva o token de login.
/// </summary>
public static class GameMessage
{
    static readonly string[] Used = ["welcome", "estado", "batalha", "erro", "captcha.pedir", "captcha.ok"];

    /// <param name="frame">Parâmetros do evento Network.webSocketFrameReceived, em JSON.</param>
    public static string? FromFrame(string frame)
    {
        try
        {
            using var doc = JsonDocument.Parse(frame);
            var payload = doc.RootElement.GetProperty("response").GetProperty("payloadData").GetString();
            if (string.IsNullOrEmpty(payload)) return null;
            using var message = JsonDocument.Parse(payload);
            return message.RootElement.ValueKind == JsonValueKind.Object
                && message.RootElement.TryGetProperty("t", out var type)
                && type.ValueKind == JsonValueKind.String
                && Used.Contains(type.GetString()) ? payload : null;
        }
        catch (JsonException)
        {
            return null; // quadro binário ou de outro serviço
        }
    }
}
