# Reels do Livrinho dos Sonhos

Publicação automática dos vídeos curtos do Livrinho como Reels no Instagram [@livrinhodossonhos](https://www.instagram.com/livrinhodossonhos/), no mesmo esquema do No Play No Games.

- `agenda.json`: o que sai e quando (horário de Brasília).
- `reels/`: os vídeos que ainda vão sair. Depois de publicado, o vídeo é apagado daqui.
- `scripts/publicar-agenda.mjs`: publica o que já está na hora. Roda no GitHub Actions de hora em hora (`.github/workflows/reels.yml`), com o token no segredo `META_IG_ACCESS_TOKEN`.

O repositório é privado: o vídeo vai do próprio arquivo para a Meta, sem link público.

Para agendar: `node instagram/agendar.mjs` na pasta Happy Dreams. Para conferir e renovar o token: `node instagram/testar-token.mjs`.
