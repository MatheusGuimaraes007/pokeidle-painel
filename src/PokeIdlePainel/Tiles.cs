using System.Drawing;

namespace PokeIdlePainel;

/// <summary>Divide a área entre as contas. 1: inteira. 2: lado a lado. 3 ou 4: duas linhas (com 3, a última ocupa a linha de baixo).</summary>
public static class Tiles
{
    public static Rectangle[] Layout(Rectangle area, int count)
    {
        var rows = count <= 2 ? 1 : 2;
        return Enumerable.Range(0, count).Select(i =>
        {
            var row = i / 2;
            var columns = Math.Min(2, count - row * 2);
            var column = i % 2;
            int x0 = area.X + area.Width * column / columns, x1 = area.X + area.Width * (column + 1) / columns;
            int y0 = area.Y + area.Height * row / rows, y1 = area.Y + area.Height * (row + 1) / rows;
            return Rectangle.FromLTRB(x0, y0, x1, y1);
        }).ToArray();
    }
}
