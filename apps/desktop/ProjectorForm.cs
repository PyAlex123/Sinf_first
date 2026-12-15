using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Sinf.Desktop.Core;

namespace Sinf.Desktop;

/// <summary>
/// The projector (CLAUDE.md §4.4, K1): the lesson's projector page in a window of its own, so the
/// teacher's panel stays where it is. With a second screen it fills that screen; with one screen it
/// covers it, and the page shows a small panel to turn the lesson and to close the show. Its keys
/// (a clicker's, Esc) come back as <see cref="KeyPressed"/>; the window does nothing else.
/// </summary>
internal sealed class ProjectorForm : Form
{
    private readonly WebView2 view = new() { Dock = DockStyle.Fill };
    private readonly CoreWebView2Environment environment;
    private readonly string address;
    private readonly Func<string, bool> isOurs;
    private readonly string? lanUrl;

    /// <summary>A clicker key from the page: <c>next</c>, <c>prev</c> or <c>attention</c>.</summary>
    public event Action<string>? KeyPressed;

    /// <param name="environment">The panel's own WebView2 environment: the same profile, the same sign-in.</param>
    /// <param name="url">The projector page of the lesson on this computer's server.</param>
    /// <param name="isOurs">The panel's rule for addresses: only this computer's lesson server.</param>
    /// <param name="lanUrl">The room's address for the children, shown with the lesson's code and QR.</param>
    public ProjectorForm(
        CoreWebView2Environment environment,
        string url,
        ProjectorPlace place,
        Func<string, bool> isOurs,
        string? lanUrl)
    {
        this.environment = environment;
        this.isOurs = isOurs;
        this.lanUrl = lanUrl;
        address = place.Solo ? $"{url}?solo=1" : url;

        Text = "Sinf — проектор";
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        Bounds = new Rectangle(place.Screen.X, place.Screen.Y, place.Screen.Width, place.Screen.Height);
        // Over everything only when it shares the teacher's screen: on a projector of its own the
        // teacher may still drag a program there to show it.
        TopMost = place.Solo;
        BackColor = Palette.Background;
        Controls.Add(view);
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try
        {
            await OpenAsync().ConfigureAwait(true);
        }
        catch (Exception error) when (error is InvalidOperationException or COMException or ArgumentException)
        {
            // No page, no show: the teacher's panel is untouched, the button can be pressed again.
            Close();
        }
    }

    private async Task OpenAsync()
    {
        await view.EnsureCoreWebView2Async(environment).ConfigureAwait(true);
        var core = view.CoreWebView2;
        var settings = core.Settings;
        settings.AreDevToolsEnabled = false;
        settings.AreDefaultContextMenusEnabled = false;
        settings.IsStatusBarEnabled = false;
        settings.AreBrowserAcceleratorKeysEnabled = false;
        settings.IsSwipeNavigationEnabled = false;
        settings.IsZoomControlEnabled = false;

        // The page knows it is in the teacher's app, so its keys and its panel talk to this window.
        var host = JsonSerializer.Serialize(new
        {
            isDesktop = true,
            role = "teacher",
            version = typeof(ProjectorForm).Assembly.GetName().Version?.ToString() ?? "0",
            lanUrl,
            window = "projector",
        });
        await core.AddScriptToExecuteOnDocumentCreatedAsync($"window.sinfHost = {host};")
            .ConfigureAwait(true);

        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.NavigationStarting += (_, e) =>
        {
            if (!isOurs(e.Uri))
            {
                e.Cancel = true;
            }
        };
        core.WebMessageReceived += (_, e) =>
        {
            if (Uri.TryCreate(e.Source, UriKind.Absolute, out var from) && isOurs(from.ToString()))
            {
                OnPageMessage(e.WebMessageAsJson);
            }
        };

        core.Navigate(address);
    }

    private void OnPageMessage(string json)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object
                || !root.TryGetProperty("type", out var type)
                || type.GetString() != "key"
                || !root.TryGetProperty("key", out var key))
            {
                return;
            }

            var name = key.ValueKind == JsonValueKind.String ? key.GetString() : null;
            if (name == "close")
            {
                Close();
            }
            else if (name is "next" or "prev" or "attention")
            {
                KeyPressed?.Invoke(name);
            }
        }
        catch (JsonException)
        {
            // Not ours.
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            view.Dispose();
        }

        base.Dispose(disposing);
    }
}
