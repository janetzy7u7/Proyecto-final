using System.Net;
using System.Text;
using System.Threading.RateLimiting;
using Equipo5.Api.Data;
using Equipo5.Api.Infrastructure;
using Equipo5.Api.Models;
using Equipo5.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;
using MySql.Data.MySqlClient;

var builder = WebApplication.CreateBuilder(args.Where(a => a != "--init-users").ToArray());
var config = builder.Configuration;
var key = config["Jwt:Key"] ?? "";
if (Encoding.UTF8.GetByteCount(key) < 32 || string.IsNullOrWhiteSpace(config["Jwt:Issuer"])
    || string.IsNullOrWhiteSpace(config["Jwt:Audience"]) || config.GetValue<int>("Jwt:ExpirationMinutes") is < 1 or > 1440)
    throw new InvalidOperationException("Revisa Jwt: Key debe tener al menos 32 bytes; Issuer, Audience y ExpirationMinutes son obligatorios.");
if (config.GetValue<int>("Security:LockoutMinutes") < 1 || config.GetValue<int>("Security:MaxFailedLoginAttempts") < 1)
    throw new InvalidOperationException("Security:LockoutMinutes y Security:MaxFailedLoginAttempts deben ser mayores que cero.");

var connectionString = config.GetConnectionString("Northwind")!;
builder.Services.AddScoped<MySqlConnection>(_ => new MySqlConnection(connectionString));
builder.Services.AddDbContext<ContextoDB>((services, options) =>
    options.UseMySQL(services.GetRequiredService<MySqlConnection>()));
builder.Services.AddDbContext<UsuariosDB>((services, options) =>
    options.UseMySQL(services.GetRequiredService<MySqlConnection>()));
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.ForwardLimit = 1;

    foreach (var proxyAddress in config.GetSection("ForwardedHeaders:KnownProxies").Get<string[]>() ?? [])
    {
        if (!IPAddress.TryParse(proxyAddress, out var address))
            throw new InvalidOperationException("ForwardedHeaders:KnownProxies debe contener direcciones IP válidas.");
        options.KnownProxies.Add(address);
    }
});
builder.Services.AddScoped<IPasswordHasher<ApiUser>, PasswordHasher<ApiUser>>();
builder.Services.AddScoped<TokenService>();
builder.Services.AddScoped<NorthwindService>();
builder.Services.AddScoped<OrderService>();
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options =>
{
    options.MapInboundClaims = false;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true, ValidIssuer = config["Jwt:Issuer"],
        ValidateAudience = true, ValidAudience = config["Jwt:Audience"],
        ValidateLifetime = true, RequireExpirationTime = true,
        ValidateIssuerSigningKey = true, IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)),
        ValidAlgorithms = [SecurityAlgorithms.HmacSha256], ClockSkew = TimeSpan.Zero,
        NameClaimType = "name", RoleClaimType = "role"
    };
    options.Events = new JwtBearerEvents
    {
        OnTokenValidated = async context =>
        {
            if (!int.TryParse(context.Principal?.FindFirst("sub")?.Value, out var id)) { context.Fail("Token inválido."); return; }
            var db = context.HttpContext.RequestServices.GetRequiredService<UsuariosDB>();
            var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == id, context.HttpContext.RequestAborted);
            var stamp = context.Principal?.FindFirst("security_stamp")?.Value
                ?? context.Principal?.FindFirst("stamp")?.Value;
            if (user is null || !user.IsActive || user.SecurityStamp != stamp
                || user.Role != context.Principal?.FindFirst("role")?.Value)
                context.Fail("Sesión revocada.");
        }
    };
});
builder.Services.AddAuthorization(o => o.AddPolicy("WriteCatalog", p => p.RequireRole(AppRoles.Admin, AppRoles.Empleado)));
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("login", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
});
var allowedOrigins = config.GetSection("Cors:AllowedOrigins").Get<string[]>()?
    .Where(origin => !string.IsNullOrWhiteSpace(origin))
    .Select(origin => origin.Trim())
    .ToArray() ?? [];
// Sin orígenes declarados la API no emite Access-Control-Allow-Origin y el preflight del navegador falla.
if (allowedOrigins.Length == 0 && !builder.Environment.IsDevelopment())
    throw new InvalidOperationException("Cors:AllowedOrigins debe declarar al menos un origen permitido (por ejemplo https://gan.devnoway.com).");
builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
{
    if (allowedOrigins.Length > 0)
        policy.WithOrigins(allowedOrigins);
    else
        policy.AllowAnyOrigin();
    policy.AllowAnyHeader().AllowAnyMethod();
}));
builder.Services.AddExceptionHandler<ApiExceptionHandler>();
builder.Services.AddProblemDetails();
builder.Services.AddControllers(options => options.Filters.Add(new InputSanitizerFilter()));
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new OpenApiInfo { Title = "Equipo 5 — Northwind y usuarios", Version = "v1" });
    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http, Scheme = "bearer", BearerFormat = "JWT",
        Description = "Pega solamente accessToken."
    });
    options.AddSecurityRequirement(document => new OpenApiSecurityRequirement { [new OpenApiSecuritySchemeReference("Bearer", document)] = [] });
    options.OperationFilter<PublicEndpointFilter>();
});

var app = builder.Build();
if (args.Contains("--init-users")) { await UserInitializer.RunAsync(app.Services, config); return; }
app.UseForwardedHeaders();
app.UseMiddleware<SecurityHeadersMiddleware>();
if (!app.Environment.IsDevelopment())
    app.UseHsts();
app.UseHttpsRedirection();
app.UseExceptionHandler();
app.UseStatusCodePages(async statusContext =>
{
    var response = statusContext.HttpContext.Response;
    var (title, detail) = response.StatusCode switch
    {
        StatusCodes.Status401Unauthorized =>
            ("No autenticado", "Las credenciales no son válidas o la sesión ya no está vigente."),
        StatusCodes.Status403Forbidden =>
            ("Acceso denegado", "No tienes permiso para realizar esta operación o consultar este recurso."),
        StatusCodes.Status404NotFound =>
            ("Recurso no encontrado", "No se encontró el recurso solicitado."),
        StatusCodes.Status429TooManyRequests =>
            ("Demasiadas solicitudes", "Se alcanzó el límite de solicitudes. Inténtalo más tarde."),
        _ => ("Solicitud no completada", "No fue posible completar la solicitud.")
    };
    response.ContentType = "application/problem+json";
    await response.WriteAsJsonAsync(new Microsoft.AspNetCore.Mvc.ProblemDetails
    {
        Status = response.StatusCode,
        Title = title,
        Detail = detail,
        Instance = statusContext.HttpContext.Request.Path
    }, statusContext.HttpContext.RequestAborted);
});
app.UseRouting();
app.UseCors();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
// IIS/Production no publica Swagger. Development conserva las pruebas locales.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(o => o.SwaggerEndpoint("v1/swagger.json", "Equipo 5 v1"));
}
app.MapControllers();
app.Run();

public class PublicEndpointFilter : Swashbuckle.AspNetCore.SwaggerGen.IOperationFilter
{
    public void Apply(OpenApiOperation operation, Swashbuckle.AspNetCore.SwaggerGen.OperationFilterContext context)
    {
        if (context.ApiDescription.ActionDescriptor.EndpointMetadata.OfType<Microsoft.AspNetCore.Authorization.IAllowAnonymous>().Any())
            operation.Security = [];
    }
}
