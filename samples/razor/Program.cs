using Microsoft.AspNetCore.DataProtection;
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddDataProtection().UseEphemeralDataProtectionProvider();
builder.Services.AddRazorPages();
var app = builder.Build();
app.MapGet("/", () => Results.Redirect("/tr", preserveMethod: true));
app.MapRazorPages();
app.Run();
