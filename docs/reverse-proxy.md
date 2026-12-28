# Serving the production build

`npm run build` writes static files to `dist/`. A reverse proxy serves them and forwards `/api/` to the hub, so the browser
only talks to one origin. Leave `MCPHUB_CORS_ALLOWED_ORIGINS` of the hub empty.

The proxy has to:

- use HTTPS, because every request carries the admin key,
- answer unknown paths with `index.html`, because the pages are created in the browser,
- forward only `/api/`, not `/actuator` or the API documentation of the hub,
- send the headers below,
- not log request headers,
- limit who can reach it, for example to a VPN. The hub does not slow down failed logins.

## Example for nginx

This is a starting point. Change the names and paths, and test it before you rely on it.

```nginx
# In the http block. Slows down guessing the key.
limit_req_zone $binary_remote_addr zone=hub_api:1m rate=10r/s;

server {
    listen 443 ssl;
    server_name hub.example.com;
    ssl_certificate     /etc/ssl/hub.example.com.crt;
    ssl_certificate_key /etc/ssl/hub.example.com.key;

    root /srv/agentworks-mcp-hub-web/dist;

    # nginx drops these in every location that has an add_header of its own. So do not add one there.
    add_header Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" always;
    add_header Referrer-Policy "no-referrer" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    add_header Cross-Origin-Opener-Policy "same-origin" always;
    add_header Cross-Origin-Resource-Policy "same-origin" always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()" always;
    add_header Strict-Transport-Security "max-age=31536000" always;

    location / {
        try_files $uri /index.html;
    }

    # A missing file must not be answered with index.html.
    location /assets/ {
        try_files $uri =404;
    }

    location /api/ {
        limit_req zone=hub_api burst=40 nodelay;
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        # Starting a run waits for its result. Longer than MCPHUB_RUNS_TIMEOUT of the hub, which is 120 seconds by
        # default. The UI itself waits for up to 11 minutes.
        proxy_read_timeout 180s;
    }
}
```

The headers come from [config/security-headers.ts](../config/security-headers.ts), apart from
`Strict-Transport-Security`, which only makes sense with HTTPS. `npm run preview` serves `dist/` with them on
<http://127.0.0.1:4173>, so you can try a build before you deploy it.
