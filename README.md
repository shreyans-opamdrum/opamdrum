# Opamdrum

Static site on Firebase Hosting (project `opamdrum-cba11`). Site files are in `public/`.

- Check the site: `npm ci && npm run build`
- Preview locally: `npx firebase-tools serve --only hosting`

## CI/CD

- Pull request: builds and deploys to a temporary preview URL.
- Push or merge to `main`: builds and deploys to the live site.
