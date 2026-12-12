using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddDataProtection().UseEphemeralDataProtectionProvider();
builder.Services.AddControllersWithViews();
var app = builder.Build();
app.MapGet("/", () => Results.Redirect("/tr", preserveMethod: true));
app.MapControllers();
app.Run();

[Route("tr")]
public sealed class PreviewController : Controller
{
    [HttpGet]
    public ContentResult Index() =>
        Content("<!doctype html><html lang='tr'><title>Lumorca</title><h1>Lumorca ASP.NET Core MVC örneği</h1></html>", "text/html; charset=utf-8");
}
