# TriAvante 6.2 — publicación pública

1. Descomprime el ZIP. Crea un repositorio nuevo en GitHub (por ejemplo, `triavante`). Sube **el contenido** de esta carpeta, incluyendo `public/index.html`, `server.js`, `package.json` y `render.yaml`, no el ZIP.
2. En Render, New > Web Service, conecta el repositorio. Runtime Node, rama main, Root Directory vacío, Build Command `npm install`, Start Command `npm start`, Health Check Path `/health`, plan Free si está disponible.
3. En Environment Variables añade `APIFY_TOKEN` con tu token de Apify (Settings > API & Integrations). No lo publiques ni lo guardes en GitHub. No se requiere ninguna contraseña de entrada.
4. Despliega. Visita la URL asignada por Render. `/api/status` debe devolver `{"analytics":true,"provider":"Apify"}`. Eso confirma que existe el token configurado, no que sea válido.
5. En Analytics prueba un perfil comercial público propio o autorizado. Acepta la confirmación de consumo. Verifica en Apify > Runs la ejecución. Instagram usa Instagram Profile Scraper, TikTok usa Clockworks TikTok Scraper, Facebook usa Facebook Posts Scraper. Facebook no obtiene seguidores con este actor; métricas ausentes quedan vacías. Se normalizan solo datos disponibles, hasta 12 publicaciones recientes. La conexión externa real debe verificarse con tu cuenta.

No hay autenticación ni cupo diario por visitante. Se permiten hasta cuatro consultas simultáneas y se agrupan consultas idénticas que estén en curso. Cualquiera con la URL puede consumir créditos. El token se guarda solo en el servidor. No hay IA generativa externa, base de datos compartida ni envío automático de WhatsApp. Los datos locales de cada navegador permanecen separados. Usa perfiles públicos respetando reglas aplicables.

Prueba local: Node 22+, `npm test`, luego `npm start`. Para una consulta real local configura la variable `APIFY_TOKEN` antes de iniciar. Las pruebas incluidas usan respuestas simuladas y no gastan créditos.
