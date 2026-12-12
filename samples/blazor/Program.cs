using Microsoft.AspNetCore.DataProtection;
using Lumorca.Blazor.Components;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddDataProtection().UseEphemeralDataProtectionProvider();
builder.Services.AddRazorComponents().AddInteractiveServerComponents();
var app = builder.Build();
app.UseAntiforgery();
app.MapGet("/", () => Results.Redirect("/tr", preserveMethod: true));
app.MapRazorComponents<App>().AddInteractiveServerRenderMode();
app.Run();
