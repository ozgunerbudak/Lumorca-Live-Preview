var builder = WebApplication.CreateBuilder(args);
builder.Services.AddRazorPages();
var app = builder.Build();
app.MapGet("/", () => Results.Redirect("/tr", preserveMethod: true));
app.MapRazorPages();
app.Run();
