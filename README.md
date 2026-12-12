# Chattr

Chattr is a local-first, one-to-one messaging application built with React 19, Vite, Tailwind CSS, IndexedDB, and WebRTC.

## Development

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

## Production build

```bash
npm run build
npm run preview
```

## Netlify deployment

1. Push the repository to GitHub.
2. Create a Netlify site from the repository.
3. Use `npm run build` as the build command and `dist` as the publish directory.
4. The included `netlify.toml` configures the SPA redirect.

Netlify hosts the frontend only. WebRTC signaling and TURN relay services are not included in the frontend deployment.

## Privacy limitation

Chattr stores local profile and chat data in IndexedDB in the user's browser. Clearing browser site data or using another device does not preserve that data unless a backup exists.
