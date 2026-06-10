# Cartoonify — video character swap template

Record a short video in the browser, pick (or generate) an AI character, and
[Kling Motion Control](https://klingai.com) transfers your motion onto it — a
cartoon version of you. Built on Next.js, the [Vercel AI SDK](https://sdk.vercel.ai),
the [AI Gateway](https://vercel.com/ai-gateway), durable [Workflows](https://vercel.com/docs/workflow),
Vercel Blob, and Neon Postgres.

This is an open-source **template**: no login, deploy your own copy in a few minutes.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/suarezesteban/cartoonify-video-template&env=AI_GATEWAY_API_KEY,DATABASE_URL,NEXT_PUBLIC_APP_URL&envDescription=AI%20Gateway%20key%2C%20Postgres%20URL%2C%20and%20your%20public%20app%20URL)

## How it works

1. **Record** — the browser's MediaRecorder captures a clip; it's uploaded to **Vercel Blob**.
2. **Character** — pick a built-in character, or generate one with **Grok** (`xai/grok-imagine-image`) through the AI SDK + AI Gateway.
3. **Generate** — a durable **Vercel Workflow** runs **Kling Motion Control** (`klingai/kling-v3.0-motion-control`) via the AI Gateway, saves the result to Blob, and records it in **Postgres**.
4. **Watch / share / download** — results show in-app with a shareable `/{uuid}` link.

There's **no login**. Each browser gets an anonymous id (an httpOnly cookie) that
scopes its own history and share links. Everything is billed to your single
`AI_GATEWAY_API_KEY`.

## Setup

You need three things (Cloudinary and email are optional):

1. **AI Gateway key** → set `AI_GATEWAY_API_KEY`.
   Create at `https://vercel.com/<your-team>/~/ai-gateway → API Keys`. Make sure
   the Kling and Grok models above are available on your gateway.
2. **Postgres** (Neon recommended) → set `DATABASE_URL`, then run the migration:
   ```bash
   psql "$DATABASE_URL" -f scripts/init.sql
   ```
   This creates `generations`, `reference_images`, and `character_usage`.
3. **Vercel Blob** → add a Blob store to the project (auto-sets `BLOB_READ_WRITE_TOKEN`
   on Vercel; for local dev copy the token into `.env.local`).
4. Set **`NEXT_PUBLIC_APP_URL`** to your deployed URL (used for share/email links).

### Optional: PiP + watermark on download (Cloudinary)

Downloads work without Cloudinary — they just save the raw generated MP4. To get
the picture-in-picture (your original clip) + watermark composite:

- Set `CLOUDINARY_CLOUD_NAME`, `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
- In Cloudinary → **Settings → Security → Allowed fetch domains**, add your Blob
  host (`*.public.blob.vercel-storage.com`). Without this, Cloudinary fetch 404s
  and the app falls back to the raw MP4.
- Optionally set `NEXT_PUBLIC_WATERMARK_TEXT` (empty = no watermark).

### Optional: completion email (Resend)

Set `RESEND_API_KEY` and `EMAIL_FROM` (a domain verified in Resend). Email is
skipped silently if either is unset. Note: with no login the app has no address
to email — wire up an email-collection input if you want this.

## Local development

```bash
npm install
cp .env.example .env.local   # fill in the required vars
psql "$DATABASE_URL" -f scripts/init.sql
npm run dev
```

## Customizing

- **Default characters**: `lib/constants.ts` (`DEFAULT_CHARACTERS`). Images currently
  load from the original public Blob store; re-host them on your own Blob and update
  the URLs to make the template fully self-contained.
- **Prompts / models**: the Grok prompt lives in `workflows/generate-character.ts`;
  the Kling call (and model id) in `workflows/generate-video.tsx`.

## License

MIT.
