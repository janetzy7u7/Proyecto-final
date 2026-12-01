# Northwind Ventas — SPA

- Ruta: `C:\xampp\virtualhost\gan` · Puerto **86** · Hostname `gan.devnoway.com`.
- SPA en HTML5 + CSS3 + JavaScript modular (ES Modules). **No hay build ni `package.json`**: se sirve estático (`index.html`).
- Consume el API REST ASP.NET Core + MySQL en el puerto **5055** (`northwind.devnoway.com`), BD `northwind`/`nwind`.
- La API **no vive en esta carpeta**: está en `C:\Users\alelo\OneDrive\Desktop\PROYECTO PATY\back-paty\sistema-ventas-northwind-main` (`Equipo5.Api.csproj`, `net10.0`, `http://0.0.0.0:5055`, BD `nwind`).
- El backend usa user-secrets para la conexión MySQL y `Jwt:Key`; no pongas credenciales en `appsettings.json`. Si 5055 no responde, revisa ese proyecto antes de tocar el frontend.
- Roles: Visitante, Cliente, Empleado, Admin (catálogo, ventas, clientes, empleados, usuarios).
- Verificar: `curl -I http://localhost:86/` y que 5055 esté arriba.
