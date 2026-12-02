using System.Diagnostics;
using Microsoft.Win32;
using System.Windows.Forms;

internal static class Program
{
    private const string Site = "https://all.serula.site/nesting/";
    [STAThread]
    private static int Main(string[] args)
    {
        if (args.Length == 1 && args[0] == "--self-test")
            return Uri.TryCreate(Site, UriKind.Absolute, out var uri)
                && uri.Scheme == "https" && uri.Host == "all.serula.site" && uri.AbsolutePath == "/nesting/" ? 0 : 1;
        try
        {
            var edge = FindEdge();
            if (edge is null)
            {
                MessageBox.Show("Microsoft Edge bulunamadı. Edge'i yükleyip tekrar deneyin.",
                    "Serula Nesting Pro", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return 1;
            }
            var start = new ProcessStartInfo(edge) { UseShellExecute = false };
            start.ArgumentList.Add("--app=" + Site);
            using var process = Process.Start(start);
            if (process is null) throw new InvalidOperationException("Edge başlatılamadı.");
            return 0;
        }
        catch (Exception ex)
        {
            MessageBox.Show("Serula başlatılamadı: " + ex.Message, "Serula Nesting Pro",
                MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    private static string? FindEdge()
    {
        const string key = @"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe";
        foreach (var hive in new[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine })
        foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
        {
            using var root = RegistryKey.OpenBaseKey(hive, view);
            using var app = root.OpenSubKey(key);
            if (app?.GetValue(null) is string path && File.Exists(path)) return path;
        }
        foreach (var folder in new[] { Environment.SpecialFolder.ProgramFilesX86,
            Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.LocalApplicationData })
        {
            var root = Environment.GetFolderPath(folder);
            if (string.IsNullOrWhiteSpace(root)) continue;
            var path = Path.Combine(root, "Microsoft", "Edge", "Application", "msedge.exe");
            if (File.Exists(path)) return path;
        }
        return null;
    }
}
