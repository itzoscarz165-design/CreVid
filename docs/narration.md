# Optional AI narration

**Documentation checked:** 20 December 2026

Narration is opt-in and uses a **separate text-to-speech credential**. A scene-generation API key is never assumed to work for speech. Even at the same provider, access to a chat/text model does not guarantee access to a speech model. If one key explicitly enables both capabilities, enter it in both forms; CreVid stores the configurations separately. Check that the selected TTS model and voice are enabled for your account, then use **Save & test narration**. Demo generation, silent MP4/WebM export, and JSON export need no narration key.

## Configure a voice provider

Open **AI Connection → Set up narration**, or **AI narration settings** in the command palette.

1. Choose a preset or a custom narration gateway.
2. Confirm the base URL, exact model, and voice ID/name available to your account.
3. Enter the narration provider’s own API key. A keyless loopback gateway may leave it blank.
4. Choose **Save & test narration** or **Save without testing**.

**Save & test** synthesizes a short spoken clip and may incur a provider charge. **Save without testing** makes no provider request. Provider, model, voice, output-format, and plan availability must be verified with the actual account.

| Preset | CreVid request contract | Starting point and caveat |
| --- | --- | --- |
| Groq Text to Speech | `POST /openai/v1/audio/speech`, Bearer auth | `canopylabs/orpheus-v1-english`, voice `troy`; edit for other currently available models/voices. WAV, MP3, or FLAC. |
| Gemini Interactions TTS | `POST /v1beta/interactions`, `x-goog-api-key` | Current beta Interactions shape with `store=false` and WAV output. Beta APIs and model access can change. |
| Gemini GenerateContent TTS | `POST /v1beta/models/{model}:generateContent` | Compatibility option for older preview TTS models; raw PCM is wrapped as WAV. Prefer Interactions for current models. |
| ElevenLabs | `POST /v1/text-to-speech/{voice_id}`, `xi-api-key` | Voice is an ID, not a display name. WAV/MP3/Opus availability depends on the plan. |
| OpenAI Speech | `POST /v1/audio/speech`, Bearer auth | Marked **legacy** in CreVid because the documented Speech models used by this preset have announced shutdown on 6 January 2027. Verify a currently supported model before relying on it. |
| Custom gateway | Selectable wire format and auth header | Supports OpenAI Speech, Gemini Interactions, Gemini GenerateContent, or ElevenLabs-shaped gateways. Changing only a Chat Completions URL is not sufficient. |

Official references: [Groq TTS](https://console.groq.com/docs/text-to-speech), [Gemini speech generation](https://ai.google.dev/gemini-api/docs/speech-generation), [ElevenLabs conversion](https://elevenlabs.io/docs/api-reference/text-to-speech/convert), and [OpenAI Speech](https://platform.openai.com/docs/api-reference/audio/createSpeech).

## Credential storage

- UI-saved narration settings live separately in Git-ignored **`.crevid/narration.json`** on the CreVid server. New files use mode `0600` and new directories `0700` where supported. The file is **not encrypted at rest**.
- `NARRATION_*` environment variables take precedence and make the connection read-only in the UI. See `.env.example`.
- The key is never returned by `/api/config`, written to browser storage, included in a project, or uploaded to Supabase.
- Changing provider, destination, wire format, or auth destination requires the key again so a retained key is not forwarded accidentally.
- Remote providers require HTTPS. Use the setup form only on a trusted local URL, not a shared preview or tunnel.

## Timing and export behavior

When **Include AI-generated narration** is selected, CreVid:

1. Revalidates the approved scene and sends only its beat narration captions to the separately configured provider. It does not change the approved scene, beat durations, or captions.
2. Requests one clip per beat, requires exactly one matching clip for every beat, and rejects missing, duplicate, unknown, empty, silent, oversized, or undecodable clips.
3. Decodes locally, converts to 48 kHz mono, trims only edge silence while retaining 40 ms, and places clips at cumulative, sample-rounded beat offsets.
4. Adds 60 ms start and 160 ms end separation padding. Shorter natural clips remain shorter; adjacent clips never overlap.
5. For an overrun only, reserves 120 ms of fit headroom and applies WSOLA tempo adjustment without intentional pitch shifting, up to **2×**. Draining is capped at four flush windows. CreVid does not zero-fill missing output or slice non-silent overflow; an unsafe fit stops export and asks for a shorter caption.
6. Encodes the complete track as AAC or Opus according to container/browser support. WebM narration uses Opus. MP4 probes AAC first and can use Opus where supported. Missing `AudioEncoder`/`AudioData` support disables narrated export honestly while silent export remains available.

The completion dialog reports the encoder-submitted frame count and displays **“This video contains an AI-generated voice, not a human speaker.”** Provider failure, cancellation, codec rejection, and timing-validation failure do not produce a successful download.

### Verified Chromium Opus detail

For the 12-second narrated WebM browser check on 20 December 2026:

- Container duration was exactly 12.0s; the UI reported its 360 submitted frames, and full muted playback reached a clean ending.
- The 360/720 displayed counts are encoder/internal assertions, not independent encoded-bitstream counts. `ffprobe` and `ffmpeg` were unavailable, so no independent frame count is claimed.
- Best decoded/source correlation was at lag 0 (0.99989); all three measured beat onsets were within one 48 kHz sample.
- Chromium supplied an OpusHead pre-skip of 312 samples (6.5 ms). `decodeAudioData` returned 11.9935s rather than 12s, exactly 312 samples shorter.
- Every omitted sample was zero from the intentional final padding; no measured speech was shifted or clipped.

This is a verified Chromium result, not a promise for every browser/decoder. Other browsers must be checked with real playback and decoded-audio validation.

## Verification limit

Repository tests use mocked narration providers and real local PCM/mixer/encoder checks. Production-browser validation used a mocked WAV response with the real built UI, decoder, SoundTouch mixer, Opus encoder, muxer, and player. **No real narration-provider request has succeeded during this milestone.** Account access, voices, prices, and current model availability still require the user’s own key.
